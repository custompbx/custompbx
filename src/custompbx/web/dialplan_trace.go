package web

import (
	"custompbx/dialplantrace"
	"custompbx/webStruct"
)

func startDialplanTrace(data *webStruct.MessageData) webStruct.UserResponse {
	trace, err := dialplantrace.Default.Start(data.Context.UserID(), dialplantrace.Filter{From: data.TraceFrom, To: data.TraceTo})
	if err != nil {
		return invalidRequestResponse(data.Event, err.Error())
	}
	return dataResponse(data.Event, trace)
}

func getDialplanTrace(data *webStruct.MessageData) webStruct.UserResponse {
	return dataResponse(data.Event, dialplantrace.Default.Read(data.Context.UserID(), false))
}

func stopDialplanTrace(data *webStruct.MessageData) webStruct.UserResponse {
	return dataResponse(data.Event, dialplantrace.Default.Read(data.Context.UserID(), true))
}
