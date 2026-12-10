package webStruct

import "context"

type WorkspacePushLookup func(ctx context.Context, userID, instanceID int64, event string) bool

type workspaceSubscription struct {
	instanceID int64
	id         int64
	events     map[string]bool
}

func (c *WsContext) IsWebSocket() bool {
	return c.ws != nil
}

func (c *WsContext) ClearWorkspace(instanceID, subscriptionID int64) {
	active := c.workspace.Load()
	if active != nil && active.instanceID == instanceID && active.id == subscriptionID {
		c.workspace.CompareAndSwap(active, nil)
	}
}

// Only the request reader changes the active workspace. Writers check the
// subscription snapshot again just before delivering a queued push.
func (c *WsContext) SetWorkspace(instanceID, subscriptionID int64, events []string) {
	active := c.workspace.Load()
	if active != nil && subscriptionID < active.id {
		return
	}
	names := make(map[string]bool, len(events))
	for _, event := range events {
		names[event] = true
	}
	c.Subscriptions.Clear()
	c.workspace.Store(&workspaceSubscription{instanceID: instanceID, id: subscriptionID, events: names})
}

func (c *WsContext) UpdateWorkspaceEvent(instanceID, subscriptionID int64, event string, enabled bool) {
	active := c.workspace.Load()
	if active == nil || active.instanceID != instanceID || active.id != subscriptionID {
		if enabled {
			c.SetWorkspace(instanceID, subscriptionID, []string{event})
		}
		return
	}
	names := make(map[string]bool, len(active.events)+1)
	for name := range active.events {
		names[name] = true
	}
	if enabled {
		names[event] = true
	} else {
		delete(names, event)
	}
	c.workspace.Store(&workspaceSubscription{instanceID: instanceID, id: subscriptionID, events: names})
}

func (h *WsHub) BroadcastWorkspace(data UserResponse) {
	if data.InstanceID == nil || h.shuttingDown.Load() {
		return
	}
	for _, connection := range h.snapshot() {
		scope, session := connection.workspace.Load(), connection.session.Load()
		if session == nil || session.tokenHash == "" || scope == nil || scope.instanceID != *data.InstanceID || !scope.events[data.MessageType] {
			continue
		}
		response := data
		response.SubscriptionID = scope.id
		h.enqueueOrDrop(connection, outboundMessage{response: &response, session: session, workspace: scope})
	}
}
