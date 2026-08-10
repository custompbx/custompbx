package web

import (
	"errors"
	"testing"

	"custompbx/mainStruct"
	"custompbx/webStruct"
)

func TestClassifyOperationError(t *testing.T) {
	tests := []struct {
		message string
		code    string
	}{
		{"wrong id", errorCodeInvalidRequest},
		{"empty data", errorCodeInvalidRequest},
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

func TestDependencyErrorResponseIsRetryable(t *testing.T) {
	response := dependencyErrorResponse("event", errors.New("database unavailable"))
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
