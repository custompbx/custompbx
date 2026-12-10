package web

import (
	"context"
	"crypto/rand"
	"custompbx/altStruct"
	"custompbx/cache"
	"custompbx/cfg"
	"custompbx/daemonCache"
	"custompbx/db"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"encoding/json"
	"fmt"
	"github.com/custompbx/hepparser"
	"github.com/gorilla/websocket"
	"log"
	"net/http"
	"runtime/debug"
	"time"
)

// Leave time for the response to reach the client before its 15-second timeout.
const websocketOperationTimeout = 12 * time.Second

var eventChannel chan interface{}
var messageUserLookup = findUser
var messageDispatcher = dispatchMessage
var passwordLoginAttempts = newLoginAttempts(time.Now)

func onlyAdminGroup() []int {
	return []int{mainStruct.GetAdminId()}
}

func onlyAdminAndManagerGroup() []int {
	return []int{mainStruct.GetAdminId(), mainStruct.GetManagerId()}
}

func adminOnly() []int {
	return onlyAdminGroup()
}

func adminOrManager() []int {
	return onlyAdminAndManagerGroup()
}

func onlyAdminManagerAndUserGroup() []int {
	return []int{mainStruct.GetAdminId(), mainStruct.GetManagerId(), mainStruct.GetUserId()}
}

var upgrader = websocket.Upgrader{
	ReadBufferSize:  2048,
	WriteBufferSize: 2048,
	CheckOrigin: func(r *http.Request) bool {
		return CheckWebSocketOrigin(cfg.CustomPbx.Web.OriginPolicy, cfg.CustomPbx.Web.AllowedOrigins, r)
	},
}

func SetBroadcastChannel(brChannel chan interface{}) {
	eventChannel = brChannel
}

var b = webStruct.NewWsHub()

func broadcastEvent(data webStruct.UserResponse) {
	b.Broadcast(data, coreEvents.allowedGroups(data.MessageType))
	if data.MessageType == webStruct.BroadcastConnection {
		data = localWorkspaceStatus()
	} else if coreEvents.workspaceOperation(data.MessageType) {
		instanceID := cache.GetCurrentInstanceId()
		data.InstanceID = &instanceID
	} else {
		return
	}
	b.BroadcastWorkspace(data)
	if instanceReadPeers.inbound != nil {
		peerFeed.publish(data)
	}
}

func TimeEvents() {
	twoSecondsTick := time.Tick(2 * time.Second)

	for {
		select {
		case event := <-eventChannel:
			switch event.(type) {
			case *mainStruct.Dashboard:
				broadcastEvent(webStruct.UserResponse{MessageType: webStruct.GetDashboard, Dashboard: event.(*mainStruct.Dashboard)})
			case *altStruct.ConfigSofiaProfile:
				broadcastEvent(webStruct.UserResponse{MessageType: webStruct.GetSofiaProfiles, Data: map[int64]*altStruct.ConfigSofiaProfile{event.(*altStruct.ConfigSofiaProfile).Id: event.(*altStruct.ConfigSofiaProfile)}})
			case *altStruct.ConfigSofiaProfileGateway:
				broadcastEvent(webStruct.UserResponse{MessageType: webStruct.GetSofiaProfileGateways, Data: map[int64]*altStruct.ConfigSofiaProfileGateway{event.(*altStruct.ConfigSofiaProfileGateway).Id: event.(*altStruct.ConfigSofiaProfileGateway)}})
			case *altStruct.Configurations:
				broadcastEvent(webStruct.UserResponse{MessageType: webStruct.GetModules, Module: event.(*altStruct.Configurations)})
			case *mainStruct.DialplanDebug:
				broadcastEvent(webStruct.UserResponse{MessageType: webStruct.DialplanDebug, DialplanDebug: event.(*mainStruct.DialplanDebug)})
			case *altStruct.DirectoryDomainUser:
				broadcastEvent(webStruct.UserResponse{MessageType: webStruct.GetDirectoryUser, Data: struct {
					A interface{} `json:"directory_users"`
				}{A: event.(*altStruct.DirectoryDomainUser)}})
			case *map[int64]*mainStruct.Agent:
				broadcastEvent(webStruct.UserResponse{MessageType: webStruct.SubscribeCallcenterAgents, CallcenterAgentsList: event.(*map[int64]*mainStruct.Agent)})
			case *mainStruct.DaemonState:
				broadcastEvent(webStruct.UserResponse{MessageType: webStruct.BroadcastConnection, Daemon: event.(*mainStruct.DaemonState)})
			case *hepparser.HEP:
				// broadcastEvent(webStruct.UserResponse{MessageType: webStruct.SubscribeHepPackages, HEPs: event.(*hepparser.HEP)})
			default:
				log.Printf("Unknown event type: %T - %+v\n", event, event)
			}

		case <-twoSecondsTick:
			broadcastEvent(webStruct.UserResponse{MessageType: webStruct.GetDashboard, Dashboard: dashboardSnapshot()})
		}
	}
}

func StartWS(w http.ResponseWriter, r *http.Request) {
	ws, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		fmt.Printf("ERROR on StartWS: %+v", err.Error())
		return
	}
	fmt.Println("NEW WS CONNECTION")
	wsContext := webStruct.CreateWsContext(ws)
	b.Register(wsContext)

	fmt.Println("STARTING GOROUTINES")
	go wsContext.SendWaiter(db.LookupWebSessionGroup, authorizeWorkspacePush)
	go wsContext.ReadWaiter(messageHandler)
}

func HubMetrics(w http.ResponseWriter, r *http.Request) {
	user, status := UserFromBearer(r)
	if status != http.StatusOK {
		http.Error(w, http.StatusText(status), status)
		return
	}
	if status := RequireGroups(user, mainStruct.GetAdminId()); status != http.StatusOK {
		http.Error(w, http.StatusText(status), status)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	type runtimeMetrics struct {
		webStruct.HubMetrics
		Dependencies daemonCache.Metrics `json:"dependencies"`
		Operations   RegistryMetrics     `json:"operations"`
	}
	if err := json.NewEncoder(w).Encode(runtimeMetrics{
		HubMetrics:   b.Metrics(),
		Dependencies: daemonCache.MetricsSnapshot(),
		Operations:   coreEvents.Metrics(),
	}); err != nil {
		log.Printf("component=websocket operation=write_metrics error=%q", err)
	}
}

func tokenGenerator() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%x", b)
}

func messageHandler(msg *webStruct.Message, wsContext *webStruct.WsContext) {
	requestID := ""
	event := ""
	if msg != nil {
		event = msg.Event
		if msg.Data != nil {
			requestID = msg.Data.RequestID
		}
	}
	defer func() {
		if r := recover(); r != nil {
			wsContext.RecordHandlerFailure()
			log.Printf("component=websocket connection_id=%d user_id=%d operation=message_handler panic_type=%T", wsContext.ID, wsContext.UserID(), r)
			log.Printf("component=websocket connection_id=%d user_id=%d operation=message_handler stacktrace=%q", wsContext.ID, wsContext.UserID(), string(debug.Stack()))
			response := codedErrorResponse(event, errorCodeInternal, "operation failed", false)
			sendWSResponse(wsContext, &response, requestID)
		}
	}()
	if msg == nil {
		wsContext.RecordHandlerFailure()
		response := codedErrorResponse(event, errorCodeInvalidMessage, "invalid message", false)
		sendWSResponse(wsContext, &response, requestID)
		return
	}
	if err := msg.Validate(); err != nil {
		wsContext.RecordHandlerFailure()
		response := codedErrorResponse(event, errorCodeInvalidMessage, "invalid message", false)
		sendWSResponse(wsContext, &response, requestID)
		return
	}
	if !daemonCache.DatabaseConnected() {
		response := codedErrorResponse(msg.Event, errorCodeDependencyUnavailable, "database temporarily unavailable", true)
		response.Daemon = daemonCache.Snapshot()
		sendWSResponse(wsContext, &response, requestID)
		return
	}

	msg.Data.Trim()
	msg.Data.Event = msg.Event
	msg.Data.Context = wsContext
	ctx, cancel := context.WithTimeout(context.Background(), websocketOperationTimeout)
	defer cancel()
	msg.Data.RequestContext = ctx

	if msg.Data.InstanceID != nil && (msg.Event == eventLogin || msg.Event == "get_status") {
		resp := invalidRequestResponse(msg.Event, "this operation has no instance scope")
		sendWSResponse(wsContext, &resp, requestID)
		return
	}

	// first check if it login request
	if msg.Event == eventLogin {
		resp := passwordLoginAttempts.authenticate(msg.Data, checkLogin)
		sendWSResponse(wsContext, &resp, requestID)
		return
	}
	// allow without token
	if msg.Event == "get_status" {
		resp := webStruct.UserResponse{Daemon: daemonCache.Snapshot(), MessageType: "connection"}
		sendWSResponse(wsContext, &resp, requestID)
		return
	}
	log.Printf("component=websocket connection_id=%d user_id=%d operation=%q result=received", wsContext.ID, wsContext.UserID(), msg.Event)

	// find user by token
	user, response := messageUserLookup(msg.Data)
	if user == nil {
		sendWSResponse(wsContext, &response, requestID)
		return
	}
	if !wsContext.SetSession(user, db.HashToken(msg.Data.Token)) {
		return
	}
	resp := messageDispatcher(msg.Data, wsContext)
	resp.InstanceID = msg.Data.InstanceID
	resp.SubscriptionID = msg.Data.SubscriptionID
	if resp.Error == "" && msg.Data.KeepSubscription != nil && *msg.Data.KeepSubscription {
		if msg.Data.InstanceID != nil && msg.Data.SubscriptionID > 0 && coreEvents.workspaceOperation(msg.Event) {
			wsContext.UpdateWorkspaceEvent(*msg.Data.InstanceID, msg.Data.SubscriptionID, msg.Event, true)
		} else if msg.Data.InstanceID == nil && coreEvents.maySubscribe(user, msg.Event) {
			wsContext.Subscriptions.Set(msg.Event)
		}
	}
	sendWSResponse(wsContext, &resp, requestID)
}
func dispatchMessage(data *webStruct.MessageData, wsContext *webStruct.WsContext) webStruct.UserResponse {
	ctx := data.OperationContext()
	if err := ctx.Err(); err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if data.InstanceID != nil && isWorkspaceControl(data.Event) {
		return controlWorkspace(data, wsContext)
	}
	if data.InstanceID != nil && (*data.InstanceID <= 0 || *data.InstanceID != cache.GetCurrentInstanceId()) {
		return instanceReadPeers.read(data)
	}
	response, ok := coreEvents.Dispatch(data, wsContext)
	if !ok {
		response = correlateEventResponse(data.Event, messageMainHandler(data))
	}
	// Drivers can return a PostgreSQL error instead of the context error.
	if err := ctx.Err(); err != nil && response.Error != "" {
		return dependencyErrorResponse(data.Event, err)
	}
	return response
}

func sendWSResponse(wsContext *webStruct.WsContext, resp *webStruct.UserResponse, requestID string) {
	if resp == nil {
		return
	}
	correlateRequestResponse(resp, requestID)
	if !wsContext.Enqueue(resp) {
		_ = wsContext.CloseWithReason("outbound queue full")
	}
}

func correlateRequestResponse(resp *webStruct.UserResponse, requestID string) {
	if resp != nil {
		resp.RequestID = requestID
	}
}
