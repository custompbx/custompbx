package web

import (
	"context"
	"custompbx/cache"
	"custompbx/daemonCache"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestCorrelateRequestResponse(t *testing.T) {
	response := &webStruct.UserResponse{MessageType: "event"}
	correlateRequestResponse(response, "request-42")
	if response.RequestID != "request-42" {
		t.Fatalf("request id = %q, want request-42", response.RequestID)
	}
}

func TestMessageHandlerRejectsInvalidMessage(t *testing.T) {
	context, client := testMessageHandlerContext(t)
	go context.SendWaiter(nil)

	messageHandler(&webStruct.Message{Event: "bad"}, context)

	response := readWSResponse(t, client)
	if response.MessageType != "bad" || response.Error != "invalid message" || response.ErrorCode != errorCodeInvalidMessage {
		t.Fatalf("unexpected response: %+v", response)
	}
}

func TestMessageHandlerRejectsNilMessage(t *testing.T) {
	context, client := testMessageHandlerContext(t)
	go context.SendWaiter(nil)

	messageHandler(nil, context)

	response := readWSResponse(t, client)
	if response.MessageType != "none" || response.Error != "invalid message" || response.ErrorCode != errorCodeInvalidMessage || response.Retryable {
		t.Fatalf("unexpected response: %+v", response)
	}
}

func TestMessageHandlerCorrelatesLegacyAuthenticationFailure(t *testing.T) {
	oldState := daemonCache.Snapshot()
	daemonCache.SetState(mainStruct.DaemonState{DatabaseConnection: true, ESLConnection: true})
	t.Cleanup(func() { daemonCache.SetState(*oldState) })

	oldLookup := messageUserLookup
	messageUserLookup = func(*webStruct.MessageData) (*mainStruct.WebUser, webStruct.UserResponse) {
		response := codedErrorResponse("connection", errorCodeAuthenticationRequired, "authentication required", false)
		noToken := true
		response.NoToken = &noToken
		return nil, response
	}
	t.Cleanup(func() { messageUserLookup = oldLookup })

	context, client := testMessageHandlerContext(t)
	go context.SendWaiter(nil)
	messageHandler(&webStruct.Message{
		Event: "UpdateAclList",
		Data:  &webStruct.MessageData{RequestID: "request-auth"},
	}, context)

	response := readWSResponse(t, client)
	if response.MessageType != "connection" || response.RequestID != "request-auth" || response.ErrorCode != errorCodeAuthenticationRequired || response.NoToken == nil || !*response.NoToken {
		t.Fatalf("unexpected authentication response: %+v", response)
	}
}

func TestMessageHandlerUsesOneDeadlineForAuthorizationAndDispatch(t *testing.T) {
	oldState := daemonCache.Snapshot()
	daemonCache.SetState(mainStruct.DaemonState{DatabaseConnection: true, ESLConnection: true})
	t.Cleanup(func() { daemonCache.SetState(*oldState) })

	oldLookup, oldDispatcher := messageUserLookup, messageDispatcher
	t.Cleanup(func() { messageUserLookup, messageDispatcher = oldLookup, oldDispatcher })
	var authContext context.Context
	messageUserLookup = func(data *webStruct.MessageData) (*mainStruct.WebUser, webStruct.UserResponse) {
		authContext = data.OperationContext()
		if deadline, ok := authContext.Deadline(); !ok || time.Until(deadline) > websocketOperationTimeout {
			t.Fatalf("authorization did not receive the operation deadline: %v", deadline)
		}
		return &mainStruct.WebUser{Id: 1, Login: "admin", GroupId: mainStruct.GetAdminId()}, webStruct.UserResponse{}
	}
	messageDispatcher = func(data *webStruct.MessageData, _ *webStruct.WsContext) webStruct.UserResponse {
		if data.OperationContext() != authContext {
			t.Fatal("dispatch started with a different context from authorization")
		}
		return successResponse(data.Event)
	}
	wsContext, client := testMessageHandlerContext(t)
	go wsContext.SendWaiter(nil)
	messageHandler(&webStruct.Message{Event: eventGetCDR, Data: &webStruct.MessageData{RequestID: "shared-deadline"}}, wsContext)
	if response := readWSResponse(t, client); response.RequestID != "shared-deadline" || response.Error != "" {
		t.Fatalf("unexpected response: %+v", response)
	}
	if authContext.Err() != context.Canceled {
		t.Fatalf("operation context was not released: %v", authContext.Err())
	}
}

func TestNoAccessResponseUsesStableCode(t *testing.T) {
	response := noAccessResponse()
	if response.MessageType != "no_access" || response.ErrorCode != errorCodePermissionDenied || response.Error != "access denied" || response.Retryable {
		t.Fatalf("unexpected authorization response: %+v", response)
	}
}

func TestMessageHandlerRejectsForeignInstanceWithoutSubscribing(t *testing.T) {
	oldState := daemonCache.Snapshot()
	daemonCache.SetState(mainStruct.DaemonState{DatabaseConnection: true})
	t.Cleanup(func() { daemonCache.SetState(*oldState) })
	oldLookup := messageUserLookup
	t.Cleanup(func() { messageUserLookup = oldLookup })
	messageUserLookup = func(*webStruct.MessageData) (*mainStruct.WebUser, webStruct.UserResponse) {
		return &mainStruct.WebUser{Id: 1, GroupId: mainStruct.GetAdminId()}, webStruct.UserResponse{}
	}

	wsContext, client := testMessageHandlerContext(t)
	go wsContext.SendWaiter(nil)
	foreignID := cache.GetCurrentInstanceId() + 1
	keep := true
	messageHandler(&webStruct.Message{
		Event: eventGetInstances,
		Data:  &webStruct.MessageData{InstanceID: &foreignID, RequestID: "foreign-node", KeepSubscription: &keep},
	}, wsContext)
	response := readWSResponse(t, client)
	if response.ErrorCode != errorCodeNotFound || response.RequestID != "foreign-node" ||
		response.InstanceID == nil || *response.InstanceID != foreignID {
		t.Fatalf("unexpected response for foreign instance: %+v", response)
	}
	if wsContext.Subscriptions.Get(eventGetInstances) {
		t.Fatal("foreign instance request subscribed to the local instance")
	}
}

func TestMessageHandlerReturnsDaemonStatusWhenDatabaseDown(t *testing.T) {
	oldState := daemonCache.Snapshot()
	daemonCache.SetState(mainStruct.DaemonState{DatabaseConnection: false, ESLConnection: true})
	t.Cleanup(func() { daemonCache.SetState(*oldState) })

	context, client := testMessageHandlerContext(t)
	go context.SendWaiter(nil)

	messageHandler(&webStruct.Message{Event: "anything", Data: &webStruct.MessageData{RequestID: "request-db"}}, context)

	response := readWSResponse(t, client)
	if response.MessageType != "anything" || response.RequestID != "request-db" {
		t.Fatalf("response correlation = %+v", response)
	}
	if response.ErrorCode != errorCodeDependencyUnavailable || !response.Retryable || response.Daemon == nil || response.Daemon.DatabaseConnection {
		t.Fatalf("unexpected daemon state: %+v", response.Daemon)
	}
}

func TestMessageHandlerCorrelatesUnknownEventFailure(t *testing.T) {
	oldState := daemonCache.Snapshot()
	daemonCache.SetState(mainStruct.DaemonState{DatabaseConnection: true, ESLConnection: true})
	t.Cleanup(func() { daemonCache.SetState(*oldState) })

	oldLookup := messageUserLookup
	messageUserLookup = func(*webStruct.MessageData) (*mainStruct.WebUser, webStruct.UserResponse) {
		return &mainStruct.WebUser{Id: 1, Login: "admin", GroupId: mainStruct.GetAdminId()}, webStruct.UserResponse{}
	}
	t.Cleanup(func() { messageUserLookup = oldLookup })

	context, client := testMessageHandlerContext(t)
	context.User = &mainStruct.WebUser{Id: 1, Login: "admin", GroupId: mainStruct.GetAdminId()}
	go context.SendWaiter(nil)
	messageHandler(&webStruct.Message{
		Event: "MissingOperation",
		Data:  &webStruct.MessageData{RequestID: "request-missing"},
	}, context)

	response := readWSResponse(t, client)
	if response.MessageType != "MissingOperation" || response.RequestID != "request-missing" || response.ErrorCode != errorCodeUnknownEvent || response.Retryable {
		t.Fatalf("unexpected unknown-event response: %+v", response)
	}
}

func TestMessageHandlerReturnsTerminalResponseAfterPanic(t *testing.T) {
	oldState := daemonCache.Snapshot()
	daemonCache.SetState(mainStruct.DaemonState{DatabaseConnection: true, ESLConnection: true})
	t.Cleanup(func() { daemonCache.SetState(*oldState) })

	oldDispatcher := messageDispatcher
	messageDispatcher = func(*webStruct.MessageData, *webStruct.WsContext) webStruct.UserResponse {
		panic("sensitive internal failure")
	}
	t.Cleanup(func() { messageDispatcher = oldDispatcher })

	context, client := testMessageHandlerContext(t)
	context.User = &mainStruct.WebUser{Id: 1, Login: "admin", GroupId: mainStruct.GetAdminId()}
	oldLookup := messageUserLookup
	messageUserLookup = func(*webStruct.MessageData) (*mainStruct.WebUser, webStruct.UserResponse) {
		return context.User, webStruct.UserResponse{}
	}
	t.Cleanup(func() { messageUserLookup = oldLookup })
	go context.SendWaiter(nil)

	messageHandler(&webStruct.Message{Event: "panic-event", Data: &webStruct.MessageData{RequestID: "request-panic"}}, context)

	response := readWSResponse(t, client)
	if response.MessageType != "panic-event" || response.RequestID != "request-panic" || response.ErrorCode != errorCodeInternal || response.Retryable {
		t.Fatalf("unexpected panic response: %+v", response)
	}
	if strings.Contains(response.Error, "sensitive") {
		t.Fatalf("internal error leaked to client: %+v", response)
	}
}

func testMessageHandlerContext(t *testing.T) (*webStruct.WsContext, *websocket.Conn) {
	t.Helper()
	contexts := make(chan *webStruct.WsContext, 1)
	done := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ws, err := (&websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}).Upgrade(w, r, nil)
		if err != nil {
			return
		}
		context := webStruct.CreateWsContext(ws)
		contexts <- context
		<-done
	}))
	t.Cleanup(func() { close(done) })
	t.Cleanup(server.Close)

	client, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = client.Close() })

	select {
	case context := <-contexts:
		t.Cleanup(func() { _ = context.Close() })
		return context, client
	case <-time.After(time.Second):
		t.Fatal("websocket context was not created")
		return nil, nil
	}
}

func readWSResponse(t *testing.T, client *websocket.Conn) webStruct.UserResponse {
	t.Helper()
	if err := client.SetReadDeadline(time.Now().Add(time.Second)); err != nil {
		t.Fatal(err)
	}
	_, raw, err := client.ReadMessage()
	if err != nil {
		t.Fatal(err)
	}
	var response webStruct.UserResponse
	if err := json.Unmarshal(raw, &response); err != nil {
		t.Fatal(err)
	}
	return response
}
