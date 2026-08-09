package web

import (
	"custompbx/daemonCache"
	"custompbx/webStruct"
)

func messageMainHandler(msg *webStruct.MessageData) webStruct.UserResponse {
	if !daemonCache.DatabaseConnected() {
		return webStruct.UserResponse{Daemon: daemonCache.Snapshot(), MessageType: webStruct.BroadcastConnection}
	}

	return webStruct.UserResponse{Error: "Wrong event", MessageType: "none"}
}
