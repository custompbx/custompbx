package web

import (
	"testing"

	"custompbx/mainStruct"
	"custompbx/pbxcache"
	"custompbx/webStruct"
)

func TestDialplanValidationErrorsUseStableContract(t *testing.T) {
	tests := []struct {
		name string
		call func(*webStruct.MessageData) webStruct.UserResponse
		data *webStruct.MessageData
	}{
		{name: "no-proceed missing value", call: SwitchDialplanNoProceed, data: &webStruct.MessageData{Event: "no-proceed"}},
		{name: "extensions missing context id", call: getDialplanExtensions, data: &webStruct.MessageData{Event: "extensions"}},
		{name: "move extension missing position", call: moveDialplanExtension, data: &webStruct.MessageData{Event: "move", Id: 1}},
		{name: "add action missing condition id", call: addAction, data: &webStruct.MessageData{Event: "add-action"}},
		{name: "switch debug missing value", call: switchDialplanDebug, data: &webStruct.MessageData{Event: "debug"}},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			response := test.call(test.data)
			if response.MessageType != test.data.Event || response.ErrorCode != errorCodeInvalidRequest || response.Retryable {
				t.Fatalf("unexpected validation response: %+v", response)
			}
		})
	}
}

func TestDialplanMissingResourcesUseNotFoundContract(t *testing.T) {
	pbxcache.InitCacheObjects()

	tests := []struct {
		name string
		call func(*webStruct.MessageData) webStruct.UserResponse
		data *webStruct.MessageData
	}{
		{name: "context", call: getDialplanExtensions, data: &webStruct.MessageData{Event: "context", Id: 900001}},
		{name: "extension", call: getDialplanConditions, data: &webStruct.MessageData{Event: "extension", Id: 900002}},
		{name: "condition", call: getDialplanExtenDetails, data: &webStruct.MessageData{Event: "condition", Id: 900003}},
		{name: "add extension context", call: addExtension, data: &webStruct.MessageData{Event: "add-extension", Id: 900004, Name: "test"}},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			response := test.call(test.data)
			if response.MessageType != test.data.Event || response.ErrorCode != errorCodeNotFound || response.Retryable {
				t.Fatalf("unexpected missing-resource response: %+v", response)
			}
		})
	}
}

func TestDialplanRegistryPreservesStableValidationFailure(t *testing.T) {
	registry := newHandlerRegistry()
	err := registry.Register("dialplan-validation", getDialplanExtensions, func() []int {
		return []int{mainStruct.GetAdminId()}
	})
	if err != nil {
		t.Fatal(err)
	}

	ctx := adminContext()
	response, ok := registry.Dispatch(&webStruct.MessageData{
		Event:   "dialplan-validation",
		Context: ctx,
	}, ctx)
	if !ok || response.MessageType != "dialplan-validation" || response.ErrorCode != errorCodeInvalidRequest || response.Retryable {
		t.Fatalf("unexpected registry response: %+v", response)
	}
}
