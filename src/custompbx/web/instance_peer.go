package web

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"custompbx/cache"
	"custompbx/db"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

const (
	InstancePeerReadPath = "/internal/instance/read"
	InstancePeersFileEnv = "CUSTOMPBX_INSTANCE_PEERS_FILE"
	InstancePeerTokenEnv = "CUSTOMPBX_INSTANCE_PEER_TOKEN_FILE"

	instancePeerTimeout  = 8 * time.Second
	instancePeerBodySize = 4 << 20
)

type instancePeerConfig struct {
	Origin    string `json:"origin"`
	TokenFile string `json:"token_file"`
	CAFile    string `json:"ca_file"`
}

type instancePeerTarget struct {
	endpoint string
	token    string
	client   *http.Client
}

type instancePeerRequest struct {
	Event       string                 `json:"event"`
	InstanceID  int64                  `json:"instance_id"`
	UserID      int64                  `json:"user_id"`
	Data        *webStruct.MessageData `json:"data,omitempty"`
	SessionHash string                 `json:"session_hash,omitempty"`
}

type instancePeers struct {
	targets map[int64]instancePeerTarget
	inbound *[sha256.Size]byte
}

// Set at startup before serving browser or peer requests.
var instanceReadPeers instancePeers

func ConfigureInstancePeers(peersFile, tokenFile string, httpsEnabled bool) (http.Handler, error) {
	peers := instancePeers{targets: make(map[int64]instancePeerTarget)}
	if tokenFile != "" {
		if !httpsEnabled {
			return nil, errors.New("instance peer reads require an HTTPS web listener")
		}
		token, err := readInstancePeerToken(tokenFile)
		if err != nil {
			return nil, fmt.Errorf("load inbound instance peer token: %w", err)
		}
		hash := sha256.Sum256([]byte(token))
		peers.inbound = &hash
	}
	if peersFile != "" {
		if err := peers.loadTargets(peersFile); err != nil {
			return nil, err
		}
	}
	instanceReadPeers = peers
	if peers.inbound == nil {
		return nil, nil
	}
	return http.HandlerFunc(peers.serveRead), nil
}

func (peers *instancePeers) loadTargets(path string) error {
	file, err := os.Open(path)
	if err != nil {
		return fmt.Errorf("open instance peers file: %w", err)
	}
	defer file.Close()

	var config map[int64]instancePeerConfig
	decoder := json.NewDecoder(io.LimitReader(file, 64<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&config); err != nil {
		return fmt.Errorf("decode instance peers file: %w", err)
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return errors.New("instance peers file must contain one object")
	}
	for id, entry := range config {
		if id <= 0 || id == cache.GetCurrentInstanceId() {
			return fmt.Errorf("invalid remote instance ID %d", id)
		}
		target, err := newInstancePeerTarget(entry)
		if err != nil {
			return fmt.Errorf("configure instance peer %d: %w", id, err)
		}
		peers.targets[id] = target
	}
	return nil
}

func readInstancePeerToken(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer file.Close()
	content, err := io.ReadAll(io.LimitReader(file, 1025))
	if err != nil {
		return "", err
	}
	token := strings.TrimSpace(string(content))
	if len(content) > 1024 || len(token) < 32 || strings.ContainsAny(token, " \t\r\n") {
		return "", errors.New("instance peer token must be a single value of at least 32 characters")
	}
	return token, nil
}

func newInstancePeerTarget(config instancePeerConfig) (instancePeerTarget, error) {
	origin, err := url.Parse(config.Origin)
	if err != nil || origin.Scheme != "https" || origin.Hostname() == "" || origin.User != nil ||
		origin.RawQuery != "" || origin.ForceQuery || origin.Fragment != "" || (origin.Path != "" && origin.Path != "/") {
		return instancePeerTarget{}, errors.New("instance peer origin must be an HTTPS origin")
	}
	token, err := readInstancePeerToken(config.TokenFile)
	if err != nil {
		return instancePeerTarget{}, err
	}
	tlsConfig := &tls.Config{MinVersion: tls.VersionTLS12}
	if config.CAFile != "" {
		certificates, err := os.ReadFile(config.CAFile)
		if err != nil {
			return instancePeerTarget{}, err
		}
		tlsConfig.RootCAs = x509.NewCertPool()
		if !tlsConfig.RootCAs.AppendCertsFromPEM(certificates) {
			return instancePeerTarget{}, errors.New("invalid instance peer CA file")
		}
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	transport.TLSClientConfig = tlsConfig
	transport.MaxConnsPerHost = 8
	return instancePeerTarget{
		endpoint: strings.TrimRight(origin.String(), "/") + InstancePeerReadPath,
		token:    token,
		client: &http.Client{
			Transport: transport,
			Timeout:   instancePeerTimeout,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}, nil
}

func (peers instancePeers) hasTarget(id int64) bool {
	_, ok := peers.targets[id]
	return ok
}

func (peers instancePeers) read(data *webStruct.MessageData) webStruct.UserResponse {
	target, ok := peers.targets[*data.InstanceID]
	if !ok || !coreEvents.workspaceOperation(data.Event) {
		return notFoundResponse(data.Event, "instance unavailable on this node")
	}
	if data.Context == nil || data.Context.User == nil {
		return noAccessResponse()
	}
	input := *data
	input.Token, input.Password, input.Login = "", "", ""
	input.InstanceID = nil
	request := instancePeerRequest{Event: data.Event, InstanceID: *data.InstanceID, UserID: data.Context.User.Id, Data: &input}
	if data.Event == eventPrepareCallMonitor {
		request.SessionHash = db.HashToken(data.Token)
	}
	ctx, cancel := context.WithTimeout(data.OperationContext(), instancePeerTimeout)
	defer cancel()
	access, err := workspaceAccess(ctx, request.InstanceID, request.UserID, request.Event)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if access.ID == 0 {
		return noAccessResponse()
	}
	response, err := target.read(ctx, request)
	if err != nil {
		if ctx.Err() != nil {
			return dependencyErrorResponse(data.Event, ctx.Err())
		}
		return codedErrorResponse(data.Event, errorCodeDependencyUnavailable, "instance connection unavailable", true)
	}
	return response
}

func (target instancePeerTarget) read(ctx context.Context, request instancePeerRequest) (webStruct.UserResponse, error) {
	payload, err := json.Marshal(request)
	if err != nil {
		return webStruct.UserResponse{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, target.endpoint, bytes.NewReader(payload))
	if err != nil {
		return webStruct.UserResponse{}, err
	}
	req.Header.Set("Authorization", "Bearer "+target.token)
	req.Header.Set("Content-Type", "application/json")
	httpResponse, err := target.client.Do(req)
	if err != nil {
		return webStruct.UserResponse{}, err
	}
	defer httpResponse.Body.Close()
	if httpResponse.StatusCode == http.StatusForbidden {
		return noAccessResponse(), nil
	}
	if httpResponse.StatusCode != http.StatusOK {
		return webStruct.UserResponse{}, fmt.Errorf("instance peer returned HTTP %d", httpResponse.StatusCode)
	}
	var response webStruct.UserResponse
	decoder := json.NewDecoder(io.LimitReader(httpResponse.Body, instancePeerBodySize))
	decoder.UseNumber()
	if err := decoder.Decode(&response); err != nil {
		return webStruct.UserResponse{}, err
	}
	if response.InstanceID == nil || *response.InstanceID != request.InstanceID ||
		(response.MessageType != request.Event && response.Error == "" && response.MessageType != "settings") {
		return webStruct.UserResponse{}, errors.New("unexpected instance peer response")
	}
	return response, nil
}

func (peers instancePeers) serveRead(w http.ResponseWriter, r *http.Request) {
	if !peers.authenticPeer(r) {
		http.Error(w, http.StatusText(http.StatusUnauthorized), http.StatusUnauthorized)
		return
	}
	defer r.Body.Close()
	var request instancePeerRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&request); err != nil || request.InstanceID <= 0 ||
		request.InstanceID != cache.GetCurrentInstanceId() || request.UserID <= 0 || !coreEvents.workspaceOperation(request.Event) {
		http.Error(w, http.StatusText(http.StatusBadRequest), http.StatusBadRequest)
		return
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		http.Error(w, http.StatusText(http.StatusBadRequest), http.StatusBadRequest)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), instancePeerTimeout)
	defer cancel()
	access, err := workspaceAccess(ctx, request.InstanceID, request.UserID, request.Event)
	if err != nil {
		writeAPIResponse(w, http.StatusOK, instancePeerError(request, err))
		return
	}
	if access.ID == 0 {
		http.Error(w, http.StatusText(http.StatusForbidden), http.StatusForbidden)
		return
	}
	actor := &mainStruct.WebUser{Id: request.UserID, GroupId: access.GroupID}
	if request.Event == eventGetPhoneCreds || request.Event == eventPrepareCallMonitor {
		actor, err = db.InstancePhoneIdentity(ctx, request.UserID, request.InstanceID)
		if errors.Is(err, sql.ErrNoRows) {
			response := notFoundResponse(request.Event, "no phone is assigned on this instance")
			response.InstanceID = &request.InstanceID
			writeAPIResponse(w, http.StatusOK, response)
			return
		}
		if err != nil {
			writeAPIResponse(w, http.StatusOK, instancePeerError(request, err))
			return
		}
		actor.GroupId = access.GroupID
	}
	connection := webStruct.CreateWsContext(nil)
	connection.SetUser(actor)
	data := request.Data
	if data == nil {
		data = &webStruct.MessageData{}
	}
	data.Event, data.InstanceID, data.Context, data.RequestContext = request.Event, &request.InstanceID, connection, ctx
	data.Token, data.Password, data.Login = "", "", ""
	if request.Event == eventPrepareCallMonitor {
		data.PeerSessionHash = request.SessionHash
	}
	data.Trim()
	response := dispatchMessage(data, connection)
	response.InstanceID = &request.InstanceID
	writeAPIResponse(w, http.StatusOK, response)
}

func instancePeerError(request instancePeerRequest, err error) webStruct.UserResponse {
	response := dependencyErrorResponse(request.Event, err)
	response.InstanceID = &request.InstanceID
	return response
}
