package web

import (
	"custompbx/cfg"
	"custompbx/webStruct"
	"strings"
)

const eventGetInstanceConnection = "GetInstanceConnection"
const eventSetInstanceConnection = "SetInstanceConnection"

func getInstanceConnection(data *webStruct.MessageData) webStruct.UserResponse {
	esl, err := cfg.ReadInstanceConnection()
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	esl.Pass = ""
	return dataResponse(data.Event, esl)
}

func setInstanceConnection(data *webStruct.MessageData) webStruct.UserResponse {
	esl := data.Payload.Fs.Esl
	esl.Host = strings.TrimSpace(esl.Host)
	if esl.Host == "" || esl.Port < 1 || esl.Port > 65535 || esl.Timeout < 1 || esl.CollectLogs < 0 || esl.CollectLogs > 7 {
		return invalidRequestResponse(data.Event, "invalid ESL connection settings")
	}
	saved, err := cfg.SaveInstanceConnection(esl)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	saved.Pass = ""
	return dataResponse(data.Event, saved)
}
