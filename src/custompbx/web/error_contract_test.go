package web

import (
	"errors"
	"testing"

	"custompbx/mainStruct"
	"custompbx/webStruct"

	"github.com/lib/pq"
)

func TestClassifyOperationError(t *testing.T) {
	tests := []struct {
		message string
		code    string
	}{
		{"wrong id", errorCodeInvalidRequest},
		{"empty data", errorCodeInvalidRequest},
		{"empty command", errorCodeInvalidRequest},
		{"unknown config", errorCodeInvalidRequest},
		{"no mandatory params", errorCodeInvalidRequest},
		{"too many items", errorCodeInvalidRequest},
		{"domain not found", errorCodeNotFound},
		{"user not added", errorCodeNotFound},
		{"variable name already exists", errorCodeConflict},
		{"can't update", errorCodeOperationFailed},
	}
	for _, test := range tests {
		code, retryable := classifyOperationError(test.message)
		if code != test.code || retryable {
			t.Errorf("classifyOperationError(%q) = %q, %v; want %q, false", test.message, code, retryable, test.code)
		}
	}
}

func TestConfigurationAndOperationalValidationErrorsUseStableCodes(t *testing.T) {
	tests := []struct {
		name string
		call func(*webStruct.MessageData) webStruct.UserResponse
		data *webStruct.MessageData
	}{
		{name: "profile missing id", call: runProfileCommand, data: &webStruct.MessageData{Event: "profile"}},
		{name: "queue missing id", call: runCallcenterQueueCommand, data: &webStruct.MessageData{Event: "queue"}},
		{name: "module import missing name", call: importConfModules, data: &webStruct.MessageData{Event: "module"}},
		{name: "unknown module creation", call: fromScratchConfModules, data: &webStruct.MessageData{Event: "module-create", Name: "unsupported-module"}},
		{name: "xml import missing payload", call: ImportXMLModuleConfig, data: &webStruct.MessageData{Event: "xml"}},
		{name: "cli missing command", call: runCLICommand, data: &webStruct.MessageData{Event: "cli"}},
		{name: "hep missing ids", call: GetHEPDetails, data: &webStruct.MessageData{Event: "hep"}},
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

func TestStableErrorHelpersDistinguishMissingAndDependencyFailures(t *testing.T) {
	missing := notFoundResponse("get", "profile not found")
	if missing.ErrorCode != errorCodeNotFound || missing.Retryable {
		t.Fatalf("unexpected missing response: %+v", missing)
	}

	dependency := dependencyErrorResponse("get", errors.New("database offline"))
	if dependency.ErrorCode != errorCodeDependencyUnavailable || !dependency.Retryable {
		t.Fatalf("unexpected dependency response: %+v", dependency)
	}
}

func TestRegistryHandlerRecoversAfterTransientDependencyFailure(t *testing.T) {
	attempts := 0
	registry := newHandlerRegistry()
	err := registry.Register("recovering", func(*webStruct.MessageData) webStruct.UserResponse {
		attempts++
		if attempts == 1 {
			return dependencyErrorResponse("recovering", errors.New("database offline"))
		}
		return successResponse("recovering")
	}, func() []int { return []int{mainStruct.GetAdminId()} })
	if err != nil {
		t.Fatal(err)
	}
	ctx := adminContext()
	first, ok := registry.Dispatch(&webStruct.MessageData{Event: "recovering", Context: ctx}, ctx)
	if !ok || first.ErrorCode != errorCodeDependencyUnavailable || !first.Retryable {
		t.Fatalf("unexpected first response: %+v", first)
	}
	second, ok := registry.Dispatch(&webStruct.MessageData{Event: "recovering", Context: ctx}, ctx)
	if !ok || second.Error != "" || second.MessageType != "recovering" {
		t.Fatalf("unexpected recovered response: %+v", second)
	}
}

func TestDependencyErrorResponseIsRetryable(t *testing.T) {
	response := dependencyErrorResponse("event", errors.New("database unavailable"))
	if response.ErrorCode != errorCodeDependencyUnavailable || !response.Retryable {
		t.Fatalf("unexpected dependency response: %+v", response)
	}
}

func TestNamedItemCreationDistinguishesConflictsFromDependencyFailures(t *testing.T) {
	for _, err := range []error{
		errors.New("context name already exists"),
		&pq.Error{Code: "23505", Message: "duplicate key value"},
	} {
		response := addNamedItemErrorResponse("create", err)
		if response.MessageType != "create" || response.ErrorCode != errorCodeConflict || response.Retryable {
			t.Fatalf("unexpected duplicate name response: %+v", response)
		}
	}
	response := addNamedItemErrorResponse("create", errors.New("database offline"))
	if response.ErrorCode != errorCodeDependencyUnavailable || !response.Retryable {
		t.Fatalf("unexpected dependency response: %+v", response)
	}
}

func TestRegistryNormalizesLegacyErrors(t *testing.T) {
	registry := newHandlerRegistry()
	err := registry.Register("legacy", func(*webStruct.MessageData) webStruct.UserResponse {
		return webStruct.UserResponse{Error: "record not found"}
	}, func() []int { return []int{mainStruct.GetAdminId()} })
	if err != nil {
		t.Fatal(err)
	}
	ctx := adminContext()
	response, ok := registry.Dispatch(&webStruct.MessageData{Event: "legacy", Context: ctx}, ctx)
	if !ok || response.MessageType != "legacy" || response.ErrorCode != errorCodeNotFound || response.Retryable {
		t.Fatalf("unexpected normalized response: %+v", response)
	}
}
