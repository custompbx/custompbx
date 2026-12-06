package web

import (
	"context"
	"custompbx/cache"
	"custompbx/db"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"slices"
	"strings"
)

const workspaceSelectEvent = "[Instance] Select"
const workspaceLeaveEvent = "[Instance] Leave"

func isWorkspaceControl(event string) bool {
	return event == workspaceSelectEvent || event == workspaceLeaveEvent || event == eventSubscriptionList || event == webStruct.Unsubscribe
}

func controlWorkspace(data *webStruct.MessageData, connection *webStruct.WsContext) webStruct.UserResponse {
	instanceID := *data.InstanceID
	if connection == nil || !connection.IsWebSocket() || instanceID <= 0 || data.SubscriptionID <= 0 ||
		(instanceID != cache.GetCurrentInstanceId() && !instanceReadPeers.hasTarget(instanceID)) {
		return invalidRequestResponse(data.Event, "invalid instance subscription")
	}
	if data.Event == workspaceLeaveEvent {
		connection.ClearWorkspace(instanceID, data.SubscriptionID)
		return successResponse(data.Event)
	}
	access, err := db.InstanceAccess(data.OperationContext(), data.Context.User.Id, instanceID)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if access.ID == 0 {
		return noAccessResponse()
	}
	if data.Event == webStruct.Unsubscribe && data.Name != "" {
		connection.UpdateWorkspaceEvent(instanceID, data.SubscriptionID, data.Name, false)
		return successResponse(data.Event)
	}
	events := []string{workspaceStatusEvent}
	if data.Event == eventSubscriptionList {
		if len(data.ArrVal) > 10 {
			return invalidRequestResponse(data.Event, "too many workspace subscriptions")
		}
		for _, name := range data.ArrVal {
			if permitsWorkspaceOperation(access, name) {
				events = append(events, name)
			}
		}
	}
	connection.SetWorkspace(instanceID, data.SubscriptionID, events)
	status := currentWorkspaceStatus(instanceID)
	status.MessageType = data.Event
	return status
}

func authorizeWorkspacePush(ctx context.Context, userID, instanceID int64, event string) bool {
	access, err := db.InstanceAccess(ctx, userID, instanceID)
	return err == nil && access.ID > 0 && (event == workspaceStatusEvent || permitsWorkspaceOperation(access, event))
}

func (r *handlerRegistry) markPanelOperations(names ...string) {
	for _, name := range names {
		event := r.events[name]
		event.workspace = false
		r.events[name] = event
	}
}

func (r *handlerRegistry) markWorkspaceOperations(names ...string) {
	for _, name := range names {
		event := r.events[name]
		event.workspace = true
		r.events[name] = event
	}
}

func (r *handlerRegistry) workspaceOperation(name string) bool {
	r.mx.RLock()
	defer r.mx.RUnlock()
	return r.events[name].workspace
}

func (r *handlerRegistry) workspaceOperations() []string {
	r.mx.RLock()
	defer r.mx.RUnlock()
	names := make([]string, 0, len(r.events))
	for name, event := range r.events {
		if event.workspace {
			names = append(names, name)
		}
	}
	slices.Sort(names)
	return names
}

// Only known reads are exposed under a read-only grant. Operations with
// ambiguous names stay managed until their contract is made explicit.
func workspaceReadOperation(event string) bool {
	if event == eventGetPhoneCreds {
		return false
	}
	if event == webStruct.GetDashboard || event == webStruct.DialplanDebug ||
		event == webStruct.SubscribeCallcenterAgents || event == webStruct.SubscribeCallcenterTiers {
		return true
	}
	return strings.HasPrefix(event, "Get") || strings.Contains(event, "[Get]") ||
		strings.HasPrefix(event, "[Config] Get_") || event == eventGetCDR || event == eventDialplanGetSettings
}

func workspaceAccess(ctx context.Context, instanceID, userID int64, event string) (db.AvailableInstance, error) {
	access, err := db.InstanceAccess(ctx, userID, instanceID)
	if err != nil {
		return db.AvailableInstance{}, err
	}
	if !permitsWorkspaceOperation(access, event) {
		return db.AvailableInstance{}, nil
	}
	return access, nil
}

func permitsWorkspaceOperation(access db.AvailableInstance, event string) bool {
	return access.ID > 0 && coreEvents.workspaceOperation(event) && (!access.ReadOnly || workspaceReadOperation(event)) &&
		coreEvents.maySubscribe(&mainStruct.WebUser{GroupId: access.GroupID}, event)
}
