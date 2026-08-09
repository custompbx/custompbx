package web

import (
	"custompbx/daemonCache"
	"custompbx/webStruct"
)

func messageMainHandler(msg *webStruct.MessageData) webStruct.UserResponse {
	if !daemonCache.DatabaseConnected() {
		response := codedErrorResponse(msg.Event, errorCodeDependencyUnavailable, "database temporarily unavailable", true)
		response.Daemon = daemonCache.Snapshot()
		return response
	}

	return codedErrorResponse(msg.Event, errorCodeUnknownEvent, "unknown event", false)
}
