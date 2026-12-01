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
	Protocol                 websocketProtocolContract   `json:"protocol"`
	Contracts                []websocketContract         `json:"contracts"`
	Mutations                []websocketMutationContract `json:"mutations"`
	IncrementalDirectoryUser json.RawMessage             `json:"incrementalDirectoryUser"`
	CorrelatedError          json.RawMessage             `json:"correlatedError"`
}

type websocketProtocolContract struct {
	Request struct {
		EventField        string `json:"eventField"`
		DataField         string `json:"dataField"`
		CorrelationField  string `json:"correlationField"`
		SubscriptionField string `json:"subscriptionField"`
	} `json:"request"`
	Response struct {
		EventField       string `json:"eventField"`
		CorrelationField string `json:"correlationField"`
		ErrorField       string `json:"errorField"`
	} `json:"response"`
	Compatibility struct {
		CorrelationOptionalForLegacyClients bool `json:"correlationOptionalForLegacyClients"`
		UnknownFieldsAllowed                bool `json:"unknownFieldsAllowed"`
	} `json:"compatibility"`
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
	if fixture.Version != 3 {
		t.Fatalf("contract version = %d, want 3", fixture.Version)
	}
	return fixture
}

func TestWebsocketEnvelopeContractMatchesWireTypes(t *testing.T) {
	fixture := loadWebsocketContracts(t)
	p := fixture.Protocol
	if p.Request.EventField != "event" || p.Request.DataField != "data" ||
		p.Request.CorrelationField != "request_id" || p.Request.SubscriptionField != "keep_subscription" {
		t.Fatalf("unexpected request envelope contract: %+v", p.Request)
	}
	if p.Response.EventField != "MessageType" || p.Response.CorrelationField != "request_id" || p.Response.ErrorField != "error" {
		t.Fatalf("unexpected response envelope contract: %+v", p.Response)
	}
	if !p.Compatibility.CorrelationOptionalForLegacyClients || !p.Compatibility.UnknownFieldsAllowed {
		t.Fatalf("backward compatibility flags must remain enabled: %+v", p.Compatibility)
	}

	requestID := "contract-request-id"
	keepSubscription := true
	requestJSON, err := json.Marshal(webStruct.Message{
		Event: "contract-event",
		Data:  &webStruct.MessageData{RequestID: requestID, KeepSubscription: &keepSubscription},
	})
	if err != nil {
		t.Fatal(err)
	}
	var request map[string]interface{}
	if err := json.Unmarshal(requestJSON, &request); err != nil {
		t.Fatal(err)
	}
	data, ok := request[p.Request.DataField].(map[string]interface{})
	if !ok || data[p.Request.CorrelationField] != requestID || data[p.Request.SubscriptionField] != true {
		t.Fatalf("request envelope does not match contract: %s", requestJSON)
	}

	responseJSON, err := json.Marshal(webStruct.UserResponse{
		MessageType: "contract-event",
		RequestID:   requestID,
		Error:       "contract-error",
	})
	if err != nil {
		t.Fatal(err)
	}
	var response map[string]interface{}
	if err := json.Unmarshal(responseJSON, &response); err != nil {
		t.Fatal(err)
	}
	if response[p.Response.EventField] != "contract-event" || response[p.Response.CorrelationField] != requestID || response[p.Response.ErrorField] != "contract-error" {
		t.Fatalf("response envelope does not match contract: %s", responseJSON)
	}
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
