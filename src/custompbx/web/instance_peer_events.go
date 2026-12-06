package web

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"custompbx/cache"
	"custompbx/daemonCache"
	"custompbx/webStruct"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

const InstancePeerEventsPath = "/internal/instance/events"
const workspaceStatusEvent = "[Instance] Status"

var peerStatus sync.Map
var peerFeed = &instanceEventFeed{listeners: make(map[chan []byte]struct{})}

type instanceEventFeed struct {
	mu        sync.Mutex
	listeners map[chan []byte]struct{}
}

func (feed *instanceEventFeed) publish(data webStruct.UserResponse) {
	feed.mu.Lock()
	defer feed.mu.Unlock()
	if len(feed.listeners) == 0 {
		return
	}
	payload, err := json.Marshal(data)
	if err != nil || len(payload) >= instancePeerBodySize {
		return
	}
	payload = append(payload, '\n')
	for listener := range feed.listeners {
		select {
		case listener <- payload:
		default:
			delete(feed.listeners, listener)
			close(listener)
		}
	}
}

func (feed *instanceEventFeed) add() (chan []byte, bool) {
	feed.mu.Lock()
	defer feed.mu.Unlock()
	if len(feed.listeners) >= 4 {
		return nil, false
	}
	listener := make(chan []byte, 16)
	feed.listeners[listener] = struct{}{}
	return listener, true
}

func (feed *instanceEventFeed) remove(listener chan []byte) {
	feed.mu.Lock()
	defer feed.mu.Unlock()
	delete(feed.listeners, listener)
}

func (peers instancePeers) authenticPeer(r *http.Request) bool {
	hash := sha256.Sum256([]byte(BearerToken(r)))
	return peers.inbound != nil && r.TLS != nil && subtle.ConstantTimeCompare(hash[:], peers.inbound[:]) == 1
}

func ServeInstancePeerEvents(w http.ResponseWriter, r *http.Request) {
	if !instanceReadPeers.authenticPeer(r) {
		http.Error(w, http.StatusText(http.StatusUnauthorized), http.StatusUnauthorized)
		return
	}
	listener, ok := peerFeed.add()
	if !ok {
		http.Error(w, http.StatusText(http.StatusServiceUnavailable), http.StatusServiceUnavailable)
		return
	}
	defer peerFeed.remove(listener)
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	ctrl := http.NewResponseController(w)
	writeEvent := func(payload []byte) bool {
		if err := ctrl.SetWriteDeadline(time.Now().Add(instancePeerTimeout)); err != nil {
			return false
		}
		if _, err := w.Write(payload); err != nil {
			return false
		}
		return ctrl.Flush() == nil
	}
	initial, err := json.Marshal(localWorkspaceStatus())
	if err != nil || !writeEvent(append(initial, '\n')) {
		return
	}
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-ticker.C:
			state, err := json.Marshal(localWorkspaceStatus())
			if err != nil || !writeEvent(append(state, '\n')) {
				return
			}
		case event, open := <-listener:
			if !open || !writeEvent(event) {
				return
			}
		}
	}
}

func localWorkspaceStatus() webStruct.UserResponse {
	instanceID, online := cache.GetCurrentInstanceId(), true
	return webStruct.UserResponse{MessageType: workspaceStatusEvent, InstanceID: &instanceID,
		Daemon: daemonCache.Snapshot(), PeerAvailable: &online}
}

func currentWorkspaceStatus(instanceID int64) webStruct.UserResponse {
	if instanceID == cache.GetCurrentInstanceId() {
		return localWorkspaceStatus()
	}
	if status, ok := peerStatus.Load(instanceID); ok {
		return status.(webStruct.UserResponse)
	}
	offline := false
	return webStruct.UserResponse{MessageType: workspaceStatusEvent, InstanceID: &instanceID, PeerAvailable: &offline}
}

func StartInstancePeerEvents(ctx context.Context) {
	for id, target := range instanceReadPeers.targets {
		go target.followEvents(ctx, id)
	}
}

func (target instancePeerTarget) followEvents(ctx context.Context, instanceID int64) {
	client := *target.client
	client.Timeout = 0
	for ctx.Err() == nil {
		// Rotate streams so a half-open connection cannot hold the last known
		// status indefinitely. The worker sends a state heartbeat every 5s.
		streamCtx, cancel := context.WithCancel(ctx)
		target.consumeEvents(streamCtx, cancel, &client, instanceID)
		cancel()
		offline := false
		status := webStruct.UserResponse{MessageType: workspaceStatusEvent, InstanceID: &instanceID, PeerAvailable: &offline}
		peerStatus.Store(instanceID, status)
		b.BroadcastWorkspace(status)
		timer := time.NewTimer(2 * time.Second)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

func (target instancePeerTarget) consumeEvents(ctx context.Context, cancel context.CancelFunc, client *http.Client, instanceID int64) {
	timeout := time.AfterFunc(12*time.Second, cancel)
	defer timeout.Stop()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		strings.TrimSuffix(target.endpoint, InstancePeerReadPath)+InstancePeerEventsPath, nil)
	if err != nil {
		return
	}
	req.Header.Set("Authorization", "Bearer "+target.token)
	result, err := client.Do(req)
	if err != nil {
		return
	}
	defer result.Body.Close()
	if result.StatusCode != http.StatusOK {
		return
	}
	scanner := bufio.NewScanner(result.Body)
	scanner.Buffer(make([]byte, 32<<10), instancePeerBodySize)
	for scanner.Scan() {
		var event webStruct.UserResponse
		decoder := json.NewDecoder(bytes.NewReader(scanner.Bytes()))
		decoder.UseNumber()
		if err := decoder.Decode(&event); err != nil || event.InstanceID == nil || *event.InstanceID != instanceID ||
			event.RequestID != "" || (event.MessageType != workspaceStatusEvent && !coreEvents.workspaceOperation(event.MessageType)) {
			continue
		}
		if err := decoder.Decode(new(any)); err != io.EOF {
			continue
		}
		timeout.Reset(12 * time.Second)
		if event.MessageType == workspaceStatusEvent {
			peerStatus.Store(instanceID, event)
		}
		b.BroadcastWorkspace(event)
	}
}
