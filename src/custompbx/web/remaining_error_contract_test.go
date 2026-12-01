package web

import (
	"testing"

	"custompbx/cfg"
	"custompbx/pbxcache"
	"custompbx/webStruct"
)

func requireErrorContract(t *testing.T, response webStruct.UserResponse, event, code string, retryable bool) {
	t.Helper()
	if response.MessageType != event || response.ErrorCode != code || response.Retryable != retryable || response.Error == "" {
		t.Fatalf("unexpected error response: %+v", response)
	}
}

func TestDirectoryValidationErrorsUseStableContract(t *testing.T) {
	tests := []struct {
		name string
		call func(*webStruct.MessageData) webStruct.UserResponse
		data *webStruct.MessageData
	}{
		{name: "parent missing id", call: func(data *webStruct.MessageData) webStruct.UserResponse { return getDirectoryByParent(data, nil) }, data: &webStruct.MessageData{Event: "parent"}},
		{name: "parents missing ids", call: func(data *webStruct.MessageData) webStruct.UserResponse { return getDirectoryByParents(data, nil) }, data: &webStruct.MessageData{Event: "parents"}},
		{name: "item missing id", call: func(data *webStruct.MessageData) webStruct.UserResponse { return getDirectoryById(data, nil) }, data: &webStruct.MessageData{Event: "item"}},
		{name: "domain import missing file", call: ImportXMLDomain, data: &webStruct.MessageData{Event: "domain-import"}},
		{name: "user add missing id", call: addNewUser, data: &webStruct.MessageData{Event: "user-add", Name: "1000"}},
		{name: "user add missing name", call: addNewUser, data: &webStruct.MessageData{Event: "user-add", Id: 1}},
		{name: "user import missing id", call: ImportXMLDomainUser, data: &webStruct.MessageData{Event: "user-import", File: "directory.xml"}},
		{name: "user import missing file", call: ImportXMLDomainUser, data: &webStruct.MessageData{Event: "user-import", Id: 1}},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			requireErrorContract(t, test.call(test.data), test.data.Event, errorCodeInvalidRequest, false)
		})
	}
}

func TestGlobalVariableErrorsUseStableContract(t *testing.T) {
	pbxcache.InitCacheObjects()

	tests := []struct {
		name string
		call func(*webStruct.MessageData) webStruct.UserResponse
		data *webStruct.MessageData
		code string
	}{
		{name: "update empty", call: UpdateGlobalVariable, data: &webStruct.MessageData{Event: "update"}, code: errorCodeInvalidRequest},
		{name: "switch empty", call: SwitchGlobalVariable, data: &webStruct.MessageData{Event: "switch"}, code: errorCodeInvalidRequest},
		{name: "add empty", call: AddGlobalVariable, data: &webStruct.MessageData{Event: "add"}, code: errorCodeInvalidRequest},
		{name: "delete empty", call: DelGlobalVariable, data: &webStruct.MessageData{Event: "delete"}, code: errorCodeInvalidRequest},
		{name: "move missing position", call: MoveGlobalVariable, data: &webStruct.MessageData{Event: "move", Id: 1}, code: errorCodeInvalidRequest},
		{name: "update missing variable", call: UpdateGlobalVariable, data: &webStruct.MessageData{Event: "update", Variable: webStruct.MessageDataVariable{Id: 99, Name: "test", Value: "value"}}, code: errorCodeNotFound},
		{name: "delete missing variable", call: DelGlobalVariable, data: &webStruct.MessageData{Event: "delete", Variable: webStruct.MessageDataVariable{Id: 99, Name: "test"}}, code: errorCodeNotFound},
		{name: "move missing variable", call: MoveGlobalVariable, data: &webStruct.MessageData{Event: "move", Id: 99, PreviousIndex: 1, CurrentIndex: 2}, code: errorCodeNotFound},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			requireErrorContract(t, test.call(test.data), test.data.Event, test.code, false)
		})
	}
}

func TestRemainingConfigValidationErrorsUseStableContract(t *testing.T) {
	settings := updateSettings(&webStruct.MessageData{
		Payload: cfg.GeneralCfg{Web: cfg.WebServer{OriginPolicy: "invalid"}},
	})
	requireErrorContract(t, settings, "settings", errorCodeInvalidRequest, false)

	agent := updateCallcenterAgent(&webStruct.MessageData{Event: "agent-update"})
	requireErrorContract(t, agent, "agent-update", errorCodeInvalidRequest, false)

	tier := updateCallcenterTier(&webStruct.MessageData{
		Event: "tier-update",
		Param: webStruct.Param{Name: "id", Value: "1"},
	})
	requireErrorContract(t, tier, "tier-update", errorCodeInvalidRequest, false)
}
