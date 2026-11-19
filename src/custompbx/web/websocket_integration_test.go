package web

import (
	"custompbx/cfg"
	"custompbx/daemonCache"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"custompbx/webcache"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

type websocketIntegrationEnv struct {
	server  *httptest.Server
	hub     *webStruct.WsHub
	invoked *atomic.Int64
}

func newWebsocketIntegrationEnv(t *testing.T) websocketIntegrationEnv {
	t.Helper()
	oldPolicy := cfg.CustomPbx.Web.OriginPolicy
	oldAllowed := cfg.CustomPbx.Web.AllowedOrigins
	oldState := daemonCache.Snapshot()
	oldLookup := messageUserLookup
	oldRegistry := coreEvents
	oldHub := b

	cfg.CustomPbx.Web.OriginPolicy = cfg.OriginPolicyAllowAll
	cfg.CustomPbx.Web.AllowedOrigins = nil
	daemonCache.SetState(mainStruct.DaemonState{DatabaseConnection: true, ESLConnection: true})
	invoked := &atomic.Int64{}
	coreEvents = buildCoreEvents(map[string]eventHandler{
		eventDirDomainAdd: func(*webStruct.MessageData) webStruct.UserResponse {
			invoked.Add(1)
			exists := true
			return webStruct.UserResponse{Exists: &exists}
		},
	})
	messageUserLookup = func(data *webStruct.MessageData) (*mainStruct.WebUser, webStruct.UserResponse) {
		var user *mainStruct.WebUser
		switch data.Token {
		case "admin-token":
			user = &mainStruct.WebUser{Id: 1, Login: "admin", GroupId: mainStruct.GetAdminId()}
		case "user-token":
			user = &mainStruct.WebUser{Id: 2, Login: "user", GroupId: mainStruct.GetUserId()}
		default:
			return nil, webStruct.UserResponse{MessageType: "connection", Error: "invalid token"}
		}
		data.Context.SetUser(user)
		return user, webStruct.UserResponse{}
	}
	b = webStruct.NewWsHub()
	server := httptest.NewServer(http.HandlerFunc(StartWS))
	t.Cleanup(func() {
		server.Close()
		b.Shutdown()
		cfg.CustomPbx.Web.OriginPolicy = oldPolicy
		cfg.CustomPbx.Web.AllowedOrigins = oldAllowed
		daemonCache.SetState(*oldState)
		messageUserLookup = oldLookup
		coreEvents = oldRegistry
		b = oldHub
	})
	return websocketIntegrationEnv{server: server, hub: b, invoked: invoked}
}

func (env websocketIntegrationEnv) dial(t *testing.T) *websocket.Conn {
	t.Helper()
	conn, response, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(env.server.URL, "http"), nil)
	if err != nil {
		t.Fatalf("dial websocket: status=%v err=%v", responseStatus(response), err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	waitForHubActive(t, env.hub, 1)
	return conn
}

func writeWebsocketJSON(t *testing.T, conn *websocket.Conn, value interface{}) {
	t.Helper()
	if err := conn.SetWriteDeadline(time.Now().Add(time.Second)); err != nil {
		t.Fatal(err)
	}
	if err := conn.WriteJSON(value); err != nil {
		t.Fatal(err)
	}
}

func readWebsocketResponse(t *testing.T, conn *websocket.Conn) webStruct.UserResponse {
	t.Helper()
	if err := conn.SetReadDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatal(err)
	}
	_, raw, err := conn.ReadMessage()
	if err != nil {
		t.Fatal(err)
	}
	var response webStruct.UserResponse
	if err := json.Unmarshal(raw, &response); err != nil {
		t.Fatal(err)
	}
	return response
}

func waitForHubActive(t *testing.T, hub *webStruct.WsHub, want int64) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if hub.Metrics().Active == want {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("hub active = %d, want %d", hub.Metrics().Active, want)
}

func TestWebsocketIntegrationAuthenticationAuthorizationAndContracts(t *testing.T) {
	t.Run("authenticated mutation", func(t *testing.T) {
		env := newWebsocketIntegrationEnv(t)
		conn := env.dial(t)
		writeWebsocketJSON(t, conn, map[string]interface{}{
			"event": eventDirDomainAdd,
			"data":  map[string]interface{}{"token": "admin-token", "name": "contract.example"},
		})
		response := readWebsocketResponse(t, conn)
		if response.MessageType != eventDirDomainAdd || response.Exists == nil || !*response.Exists {
			t.Fatalf("unexpected response: %+v", response)
		}
		if env.invoked.Load() != 1 {
			t.Fatalf("handler invocations = %d, want 1", env.invoked.Load())
		}
	})

	t.Run("invalid token", func(t *testing.T) {
		env := newWebsocketIntegrationEnv(t)
		conn := env.dial(t)
		writeWebsocketJSON(t, conn, map[string]interface{}{
			"event": eventDirDomainAdd,
			"data":  map[string]interface{}{"token": "bad-token", "name": "contract.example"},
		})
		response := readWebsocketResponse(t, conn)
		if response.MessageType != "connection" || response.Error != "invalid token" || env.invoked.Load() != 0 {
			t.Fatalf("unexpected response: %+v, invocations=%d", response, env.invoked.Load())
		}
	})

	t.Run("unauthorized operation", func(t *testing.T) {
		env := newWebsocketIntegrationEnv(t)
		conn := env.dial(t)
		writeWebsocketJSON(t, conn, map[string]interface{}{
			"event": eventDirDomainAdd,
			"data":  map[string]interface{}{"token": "user-token", "name": "contract.example"},
		})
		response := readWebsocketResponse(t, conn)
		if response.MessageType != "no_access" || env.invoked.Load() != 0 {
			t.Fatalf("unexpected response: %+v, invocations=%d", response, env.invoked.Load())
		}
	})

	t.Run("malformed typed payload remains correlated", func(t *testing.T) {
		env := newWebsocketIntegrationEnv(t)
		conn := env.dial(t)
		writeWebsocketJSON(t, conn, map[string]interface{}{
			"event": eventDirDomainAdd,
			"data":  map[string]interface{}{"token": "admin-token", "enabled": "not-a-boolean"},
		})
		response := readWebsocketResponse(t, conn)
		if response.MessageType != eventDirDomainAdd || response.Error != "invalid request payload" || env.invoked.Load() != 0 {
			t.Fatalf("unexpected response: %+v, invocations=%d", response, env.invoked.Load())
		}
	})
}

func TestWebsocketIntegrationLoginCooldownSurvivesReconnect(t *testing.T) {
	previous := passwordLoginAttempts
	now := time.Now()
	passwordLoginAttempts = newLoginAttempts(func() time.Time { return now })
	t.Cleanup(func() { passwordLoginAttempts = previous })
	webcache.InitCacheObjects()
	env := newWebsocketIntegrationEnv(t)
	conn := env.dial(t)
	for attempt := 1; attempt <= loginFailureLimit; attempt++ {
		writeWebsocketJSON(t, conn, &webStruct.Message{
			Event: eventLogin,
			Data:  &webStruct.MessageData{Login: "test-user", Password: "test-only"},
		})
		response := readWebsocketResponse(t, conn)
		want := errorCodeAuthenticationFailed
		if attempt == loginFailureLimit {
			want = errorCodeLoginRateLimited
		}
		if response.ErrorCode != want {
			t.Fatalf("attempt %d has code %q, want %q", attempt, response.ErrorCode, want)
		}
	}
	if err := conn.Close(); err != nil {
		t.Fatal(err)
	}
	waitForHubActive(t, env.hub, 0)

	conn = env.dial(t)
	writeWebsocketJSON(t, conn, &webStruct.Message{
		Event: eventLogin,
		Data:  &webStruct.MessageData{Login: "test-user", Password: "test-only", RequestID: "reconnected"},
	})
	response := readWebsocketResponse(t, conn)
	if response.MessageType != eventLogin || response.ErrorCode != errorCodeLoginRateLimited ||
		!response.Retryable || response.RetryAfterSeconds != 60 || response.RequestID != "reconnected" {
		t.Fatalf("response after reconnect = %+v", response)
	}
}

func TestWebsocketIntegrationDisconnectAndShutdown(t *testing.T) {
	t.Run("client disconnect removes connection", func(t *testing.T) {
		env := newWebsocketIntegrationEnv(t)
		conn := env.dial(t)
		if err := conn.Close(); err != nil {
			t.Fatal(err)
		}
		waitForHubActive(t, env.hub, 0)
	})

	t.Run("shutdown closes connections", func(t *testing.T) {
		env := newWebsocketIntegrationEnv(t)
		conn := env.dial(t)
		env.hub.Shutdown()
		waitForHubActive(t, env.hub, 0)
		if !env.hub.Metrics().ShuttingDown {
			t.Fatal("hub did not enter shutdown state")
		}
		_ = conn.SetReadDeadline(time.Now().Add(time.Second))
		if _, _, err := conn.ReadMessage(); err == nil {
			t.Fatal("client connection remained readable after hub shutdown")
		}
	})
}
