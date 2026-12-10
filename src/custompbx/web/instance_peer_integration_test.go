//go:build integration

package web

import (
	"context"
	"crypto/sha256"
	"custompbx/cache"
	"custompbx/cfg"
	"custompbx/daemonCache"
	"custompbx/db"
	"custompbx/integrationtest"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

func TestInstancePeerTLSReadAccessAndRevocation(t *testing.T) {
	schema := integrationtest.NewPostgresSchema(t)
	t.Setenv("PGOPTIONS", schema.PGOptions)
	oldConfig, oldState := cfg.CustomPbx.Db, *daemonCache.Snapshot()
	oldRegistry, oldInstanceName := coreEvents, cache.GetCurrentInstanceName()
	cfg.CustomPbx.Db = schema.Config
	db.DBConnect()
	t.Cleanup(func() {
		db.GetDB().Close()
		coreEvents = oldRegistry
		cfg.CustomPbx.Db = oldConfig
		daemonCache.SetState(oldState)
		cache.InitCacheObjects()
		cache.SetCurrentInstanceName(oldInstanceName)
		cache.SetCurrentInstance()
	})
	for _, name := range []string{"peer-panel", "peer-worker"} {
		if _, err := db.Migrate(t.Context(), name); err != nil {
			t.Fatal(err)
		}
	}
	cache.InitCacheObjects()
	cache.SetCurrentInstanceName("peer-worker")
	cache.UpdateCacheInstances()
	cache.SetCurrentInstance()
	workerID := cache.GetCurrentInstanceId()
	panelID := cache.GetFSInstances().GetByName("peer-panel").Id

	var userID int64
	err := db.GetDB().QueryRowContext(t.Context(), `
		INSERT INTO web_users (login, key, group_id, instance_id) VALUES ($1, $2, $3, $4) RETURNING id
	`, "panel-admin", "test-hash", mainStruct.GetAdminId(), panelID).Scan(&userID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.SaveWebUserToken(t.Context(), userID, "panel-test-token", "gui"); err != nil {
		t.Fatal(err)
	}
	if user, err := db.GetWebUserByTokenForInstance(t.Context(), "panel-test-token", workerID); err != nil || user != nil {
		t.Fatalf("panel token accepted on peer's normal API: %v, %v", user != nil, err)
	}
	if user, err := db.GetWebUserByTokenForInstance(t.Context(), "panel-test-token", panelID); err != nil || user == nil {
		t.Fatalf("panel token rejected on its own instance: %v, %v", user != nil, err)
	}

	var calls atomic.Int32
	peerResponse := func(data *webStruct.MessageData) webStruct.UserResponse {
		calls.Add(1)
		if *data.InstanceID != workerID || data.Context.User.Id != userID || data.Context.User.GroupId != mainStruct.GetAdminId() {
			t.Error("peer lost the target or calling user's identity")
		}
		return dataResponse(data.Event, "peer-worker")
	}
	const edit = eventSofiaProfileParamUpdate
	coreEvents = buildCoreEvents(map[string]eventHandler{
		webStruct.GetDashboard:     peerResponse,
		webStruct.GetSofiaProfiles: peerResponse,
		edit: func(data *webStruct.MessageData) webStruct.UserResponse {
			if data.Id != 43 || data.Param.Value != "test-value" || data.Token != "" {
				t.Error("workspace mutation lost its arguments or forwarded a browser token")
			}
			return peerResponse(data)
		},
	})

	secret := strings.Repeat("test-", 10)
	hash := sha256.Sum256([]byte(secret))
	worker := instancePeers{inbound: &hash}
	server := httptest.NewTLSServer(http.HandlerFunc(worker.serveRead))
	t.Cleanup(server.Close)
	files := t.TempDir()
	tokenFile, caFile := filepath.Join(files, "token"), filepath.Join(files, "ca.pem")
	if err := os.WriteFile(tokenFile, []byte(secret), 0600); err != nil {
		t.Fatal(err)
	}
	cert := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: server.Certificate().Raw})
	if err := os.WriteFile(caFile, cert, 0600); err != nil {
		t.Fatal(err)
	}
	target, err := newInstancePeerTarget(instancePeerConfig{Origin: server.URL, TokenFile: tokenFile, CAFile: caFile})
	if err != nil {
		t.Fatal(err)
	}
	panel := instancePeers{targets: map[int64]instancePeerTarget{workerID: target}}
	connection := webStruct.CreateWsContext(nil)
	connection.SetUser(&mainStruct.WebUser{Id: userID, GroupId: mainStruct.GetAdminId()})
	request := &webStruct.MessageData{Event: webStruct.GetDashboard, InstanceID: &workerID, Context: connection, RequestContext: t.Context()}
	if response := panel.read(request); response.ErrorCode != errorCodePermissionDenied || calls.Load() != 0 {
		t.Fatalf("ungranted read was forwarded: %+v", response)
	}
	if err := db.SetInstanceReadAccess(t.Context(), panelID, workerID, userID, true); err != nil {
		t.Fatal(err)
	}
	for _, event := range []string{webStruct.GetDashboard, webStruct.GetSofiaProfiles} {
		request.Event = event
		response := panel.read(request)
		if response.Error != "" || response.Data != "peer-worker" || response.InstanceID == nil || *response.InstanceID != workerID {
			t.Fatalf("unexpected peer %s response: %+v", event, response)
		}
	}
	request.Event = eventUpdateInstanceDescription
	if response := panel.read(request); response.ErrorCode != errorCodeNotFound || calls.Load() != 2 {
		t.Fatalf("write was forwarded: %+v", response)
	}
	if _, err := target.read(t.Context(), instancePeerRequest{Event: request.Event, InstanceID: workerID, UserID: userID}); err == nil {
		t.Fatal("worker accepted a write")
	}
	request.Event, request.Id, request.Param = edit, 43, webStruct.Param{Value: "test-value"}
	if response := panel.read(request); response.ErrorCode != errorCodePermissionDenied || calls.Load() != 2 {
		t.Fatalf("read-only grant reached an editor: %+v", response)
	}
	if err := db.SetInstanceAccess(t.Context(), panelID, workerID, userID, "manage"); err != nil {
		t.Fatal(err)
	}
	if response := panel.read(request); response.Error != "" || calls.Load() != 3 {
		t.Fatalf("managed workspace mutation failed: %+v", response)
	}
	wrongTokenTarget := target
	wrongTokenTarget.token = strings.Repeat("bad-token", 5)
	targetRequest := instancePeerRequest{Event: webStruct.GetDashboard, InstanceID: workerID, UserID: userID}
	if _, err := wrongTokenTarget.read(t.Context(), targetRequest); err == nil {
		t.Fatal("worker accepted the wrong peer token")
	}
	cancelled, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := target.read(cancelled, targetRequest); err == nil {
		t.Fatal("peer read ignored request cancellation")
	}
	if err := db.SetInstanceReadAccess(t.Context(), panelID, workerID, userID, false); err != nil {
		t.Fatal(err)
	}
	response, err := target.read(t.Context(), targetRequest)
	if err != nil || response.ErrorCode != errorCodePermissionDenied || calls.Load() != 3 {
		t.Fatalf("worker accepted read after revocation: %+v, %v", response, err)
	}
}
