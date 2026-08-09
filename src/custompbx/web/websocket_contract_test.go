package web

import (
	"custompbx/webStruct"
	_ "embed"
	"encoding/json"
	"reflect"
	"testing"
)

//go:embed testdata/websocket-contracts.json
var websocketContractJSON []byte

type websocketContractFixture struct {
	Version                  int                         `json:"version"`
	Contracts                []websocketContract         `json:"contracts"`
	Mutations                []websocketMutationContract `json:"mutations"`
	IncrementalDirectoryUser json.RawMessage             `json:"incrementalDirectoryUser"`
	CorrelatedError          json.RawMessage             `json:"correlatedError"`
}

type websocketMutationContract struct {
	Domain    string          `json:"domain"`
	Operation string          `json:"operation"`
	Event     string          `json:"event"`
	Request   json.RawMessage `json:"request"`
}

type websocketContract struct {
	Name     string          `json:"name"`
	Event    string          `json:"event"`
	Response json.RawMessage `json:"response"`
}

func loadWebsocketContracts(t *testing.T) websocketContractFixture {
	t.Helper()
	var fixture websocketContractFixture
	if err := json.Unmarshal(websocketContractJSON, &fixture); err != nil {
		t.Fatalf("decode websocket contracts: %v", err)
	}
	if fixture.Version != 2 {
		t.Fatalf("contract version = %d, want 2", fixture.Version)
	}
	return fixture
}

func TestWebsocketMutationContracts(t *testing.T) {
	fixture := loadWebsocketContracts(t)
	requiredDomains := []string{"directory", "callcenter", "sofia", "acl", "dialplan"}
	requiredOperations := []string{"create", "update", "delete", "enable", "disable"}
	covered := make(map[string]map[string]bool)

	for _, contract := range fixture.Mutations {
		if contract.Domain == "" || contract.Operation == "" || contract.Event == "" {
			t.Fatalf("invalid mutation contract: %+v", contract)
		}
		var request webStruct.Message
		if err := json.Unmarshal(contract.Request, &request); err != nil {
			t.Fatalf("decode %s/%s request: %v", contract.Domain, contract.Operation, err)
		}
		if err := request.Validate(); err != nil {
			t.Fatalf("validate %s/%s request: %v", contract.Domain, contract.Operation, err)
		}
		if request.Event != contract.Event {
			t.Fatalf("%s/%s request event = %q, want %q", contract.Domain, contract.Operation, request.Event, contract.Event)
		}
		if covered[contract.Domain] == nil {
			covered[contract.Domain] = make(map[string]bool)
		}
		covered[contract.Domain][contract.Operation] = true

		t.Run(contract.Domain+"/"+contract.Operation, func(t *testing.T) {
			successRegistry := buildCoreEvents(map[string]eventHandler{
				contract.Event: func(*webStruct.MessageData) webStruct.UserResponse {
					exists := true
					return webStruct.UserResponse{Exists: &exists}
				},
			})
			if !successRegistry.Has(contract.Event) {
				t.Fatalf("mutation event %q is not registered", contract.Event)
			}
			ctx := adminContext()
			request.Data.Context = ctx
			request.Data.Event = request.Event
			response, handled := successRegistry.Dispatch(request.Data, ctx)
			if !handled || response.MessageType != contract.Event || response.Exists == nil || !*response.Exists {
				t.Fatalf("success response = %+v, handled=%v", response, handled)
			}

			errorRegistry := buildCoreEvents(map[string]eventHandler{
				contract.Event: func(*webStruct.MessageData) webStruct.UserResponse {
					return webStruct.UserResponse{MessageType: "none", Error: "contract failure"}
				},
			})
			response, handled = errorRegistry.Dispatch(request.Data, ctx)
			if !handled || response.MessageType != contract.Event || response.Error != "contract failure" {
				t.Fatalf("error response = %+v, handled=%v", response, handled)
			}
		})
	}

	for _, domain := range requiredDomains {
		for _, operation := range requiredOperations {
			if !covered[domain][operation] {
				t.Errorf("missing %s/%s mutation contract", domain, operation)
			}
		}
	}
}

func TestWebsocketContractsDispatchThroughCoreRegistry(t *testing.T) {
	fixture := loadWebsocketContracts(t)
	overrides := make(map[string]eventHandler)
	responses := make(map[string]json.RawMessage)
	seen := make(map[string]bool)

	for _, contract := range fixture.Contracts {
		if contract.Name == "" || contract.Event == "" {
			t.Fatalf("invalid unnamed contract: %+v", contract)
		}
		if seen[contract.Event] {
			t.Fatalf("duplicate contract event %q", contract.Event)
		}
		seen[contract.Event] = true

		var response webStruct.UserResponse
		if err := json.Unmarshal(contract.Response, &response); err != nil {
			t.Fatalf("decode %s response: %v", contract.Name, err)
		}
		if response.MessageType != contract.Event {
			t.Fatalf("%s MessageType = %q, want %q", contract.Name, response.MessageType, contract.Event)
		}
		if contract.Event == "login" {
			if response.Token == "" || response.User == nil {
				t.Fatalf("login contract must contain a token and user")
			}
			continue
		}

		responseCopy := response
		overrides[contract.Event] = func(*webStruct.MessageData) webStruct.UserResponse { return responseCopy }
		responses[contract.Event] = contract.Response
	}

	registry := buildCoreEvents(overrides)
	for event, expected := range responses {
		t.Run(event, func(t *testing.T) {
			if !registry.Has(event) {
				t.Fatalf("contract event %q is not registered", event)
			}
			ctx := adminContext()
			actual, handled := registry.Dispatch(messageData(ctx, event), ctx)
			if !handled {
				t.Fatalf("contract event %q was not dispatched", event)
			}
			assertJSONEqual(t, expected, actual)
		})
	}
}

func TestWebsocketContractEventsRequireAuthorizedUser(t *testing.T) {
	fixture := loadWebsocketContracts(t)
	registry := buildCoreEvents(nil)
	for _, contract := range fixture.Contracts {
		if contract.Event == "login" || !registry.Has(contract.Event) {
			continue
		}
		t.Run(contract.Event, func(t *testing.T) {
			ctx := userContext()
			response, handled := registry.Dispatch(messageData(ctx, contract.Event), ctx)
			if !handled {
				t.Fatalf("contract event %q was not dispatched", contract.Event)
			}
			if response.MessageType != "no_access" {
				t.Fatalf("MessageType = %q, want no_access", response.MessageType)
			}
		})
	}
}

func TestIncrementalDirectoryUserContract(t *testing.T) {
	fixture := loadWebsocketContracts(t)
	var response struct {
		MessageType string `json:"MessageType"`
		Data        struct {
			DirectoryUser map[string]interface{} `json:"directory_users"`
		} `json:"data"`
	}
	if err := json.Unmarshal(fixture.IncrementalDirectoryUser, &response); err != nil {
		t.Fatal(err)
	}
	if response.MessageType != webStruct.GetDirectoryUser {
		t.Fatalf("MessageType = %q, want %q", response.MessageType, webStruct.GetDirectoryUser)
	}
	for _, key := range []string{"id", "name", "in_call", "talking", "call_date"} {
		if _, ok := response.Data.DirectoryUser[key]; !ok {
			t.Fatalf("incremental directory user is missing %q", key)
		}
	}
}

func assertJSONEqual(t *testing.T, expected json.RawMessage, actual interface{}) {
	t.Helper()
	var want interface{}
	if err := json.Unmarshal(expected, &want); err != nil {
		t.Fatal(err)
	}
	encoded, err := json.Marshal(actual)
	if err != nil {
		t.Fatal(err)
	}
	var got interface{}
	if err := json.Unmarshal(encoded, &got); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("response mismatch\n got: %s\nwant: %s", encoded, expected)
	}
}
