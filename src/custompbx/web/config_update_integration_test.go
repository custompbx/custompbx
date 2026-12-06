//go:build integration

package web

import (
	"bytes"
	"context"
	"custompbx/altStruct"
	"custompbx/cfg"
	"custompbx/daemonCache"
	"custompbx/db"
	"custompbx/integrationtest"
	"custompbx/intermediateDB"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestConfigParameterUpdatesReturnSavedRow(t *testing.T) {
	schema := integrationtest.NewPostgresSchema(t)
	t.Setenv("PGOPTIONS", schema.PGOptions)
	originalConfig, originalState := cfg.CustomPbx.Db, *daemonCache.Snapshot()
	cfg.CustomPbx.Db = schema.Config
	db.DBConnect()
	t.Cleanup(func() {
		_ = db.GetDB().Close()
		cfg.CustomPbx.Db = originalConfig
		daemonCache.SetState(originalState)
	})
	if err := db.GetDB().Ping(); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Migrate(t.Context(), "configuration-schema"); err != nil {
		t.Fatal(err)
	}

	suffix := strconv.FormatInt(time.Now().UnixNano(), 36)
	instanceID, err := db.SetFSInstance("config-returning-" + suffix)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = db.GetDB().Exec("DELETE FROM fs_instances WHERE id = $1", instanceID) })
	insert := func(t *testing.T, row interface{}) int64 {
		t.Helper()
		id, err := intermediateDB.InsertItem(row)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	module := &altStruct.ConfigurationsList{
		Name: "sofia-" + suffix, Module: mainStruct.ConfSofia,
		Enabled: true, Parent: &mainStruct.FsInstance{Id: instanceID},
	}
	module.Id = insert(t, module)
	profile := &altStruct.ConfigSofiaProfile{Name: "office", Enabled: true, Parent: module}
	profile.Id = insert(t, profile)
	gateway := &altStruct.ConfigSofiaProfileGateway{Name: "office-gateway", Enabled: true, Parent: profile}
	gateway.Id = insert(t, gateway)
	verto := &altStruct.ConfigurationsList{
		Name: "verto-" + suffix, Module: mainStruct.ConfVerto,
		Enabled: true, Parent: &mainStruct.FsInstance{Id: instanceID},
	}
	verto.Id = insert(t, verto)
	vertoProfile := &altStruct.ConfigVertoProfile{Name: "verto-office-" + suffix, Enabled: true, Parent: verto}
	vertoProfile.Id = insert(t, vertoProfile)

	t.Run("gateway configuration logs metadata only", func(t *testing.T) {
		logGatewayID := insert(t, &altStruct.ConfigSofiaProfileGateway{Name: "log-gateway", Enabled: true, Parent: profile})
		var logs bytes.Buffer
		output := log.Writer()
		log.SetOutput(&logs)
		defer log.SetOutput(output)

		const password = "synthetic gateway credential with spaces"
		wsContext := adminContext()
		data := messageData(wsContext, eventSofiaGatewayParamAdd)
		data.Id = logGatewayID
		data.Param = webStruct.Param{Name: "password", Value: password}
		response, ok := coreEvents.Dispatch(data, wsContext)
		if !ok || response.Error != "" {
			t.Fatalf("could not save gateway parameter: %s", response.ErrorCode)
		}
		wire, err := json.Marshal(response.Data)
		if err != nil {
			t.Fatal(err)
		}
		var saved altStruct.ConfigSofiaProfileGatewayParameter
		if err := json.Unmarshal(wire, &saved); err != nil || saved.Id == 0 || saved.Value != password {
			t.Fatal("the response did not contain the saved credential")
		}
		if reloaded := getConfigInnerParent(data, &saved); reloaded.Error != "" {
			t.Fatalf("could not reload gateway parameters: %s", reloaded.ErrorCode)
		}

		if failed, _ := coreEvents.Dispatch(data, wsContext); failed.Error == "" {
			t.Fatal("duplicate parameter was accepted")
		}
		logged := logs.String()
		if strings.Contains(logged, password) {
			t.Fatal("the gateway credential was written to the application log")
		}
		for _, want := range []string{
			fmt.Sprintf("operation=%q", data.Event),
			"object_type=*altStruct.ConfigSofiaProfileGatewayParameter",
			fmt.Sprintf("object_id=%d result=saved", saved.Id),
			"object_id=0 result=insert_failed",
		} {
			if !strings.Contains(logged, want) {
				t.Errorf("the configuration log is missing %q", want)
			}
		}
	})

	tests := []struct {
		event    string
		parentID int64
		secure   string
		newRow   func(name, secure string) interface{}
	}{
		{eventSofiaGlobalSettingUpdate, module.Id, "", func(name, _ string) interface{} {
			return &altStruct.ConfigSofiaGlobalSetting{Name: name, Value: "old", Enabled: true, Description: "keep me", Parent: module}
		}},
		{eventSofiaProfileParamUpdate, profile.Id, "", func(name, _ string) interface{} {
			return &altStruct.ConfigSofiaProfileParameter{Name: name, Value: "old", Enabled: true, Description: "keep me", Parent: profile}
		}},
		{eventSofiaGatewayParamUpdate, gateway.Id, "", func(name, _ string) interface{} {
			return &altStruct.ConfigSofiaProfileGatewayParameter{Name: name, Value: "old", Enabled: true, Description: "keep me", Parent: gateway}
		}},
		{eventVertoProfileParamUpdate, vertoProfile.Id, "true", func(name, secure string) interface{} {
			return &altStruct.ConfigVertoProfileParameter{Name: name, Value: "old", Secure: secure, Enabled: true, Description: "keep me", Parent: vertoProfile}
		}},
	}
	for _, tt := range tests {
		t.Run(tt.event, func(t *testing.T) {
			item := tt.newRow("original-"+suffix, "")
			id := insert(t, item)
			conflictingName := "existing-" + suffix
			insert(t, tt.newRow(conflictingName, tt.secure))
			context := adminContext()
			save := func(name, value string) webStruct.UserResponse {
				t.Helper()
				data := messageData(context, tt.event)
				data.Param = webStruct.Param{Id: id, Name: name, Value: value, Secure: tt.secure}
				response, ok := coreEvents.Dispatch(data, context)
				if !ok || response.MessageType != tt.event {
					t.Fatalf("update response = %+v, registered = %t", response, ok)
				}
				return response
			}

			savedName := "updated-" + suffix
			response := save(savedName, "new")
			if response.Error != "" {
				t.Fatalf("save failed: %s", response.Error)
			}
			wire, err := json.Marshal(response.Data)
			if err != nil {
				t.Fatal(err)
			}
			var saved struct {
				Id          int64
				Name        string
				Value       string
				Secure      string
				Description string
				Enabled     bool
				Position    int64
				Parent      struct{ Id int64 }
			}
			if err := json.Unmarshal(wire, &saved); err != nil {
				t.Fatal(err)
			}
			if saved.Id != id || saved.Name != savedName || saved.Value != "new" || saved.Secure != tt.secure ||
				saved.Description != "keep me" || !saved.Enabled || saved.Position != 1 || saved.Parent.Id != tt.parentID {
				t.Fatalf("returned parameter = %+v", saved)
			}
			if conflict := save(conflictingName, "rejected"); conflict.ErrorCode != errorCodeConflict || conflict.Retryable {
				t.Fatalf("duplicate name response = %+v", conflict)
			}
			if err := intermediateDB.DeleteByIdParam(item, id); err != nil {
				t.Fatal(err)
			}
			if missing := save(savedName, "gone"); missing.ErrorCode != errorCodeNotFound || missing.Retryable {
				t.Fatalf("deleted parameter response = %+v", missing)
			}
		})
	}

	t.Run("Verto position update times out and can be retried", func(t *testing.T) {
		parent := &altStruct.ConfigVertoProfile{Name: "verto-order-" + suffix, Enabled: true, Parent: verto}
		parent.Id = insert(t, parent)
		first := insert(t, &altStruct.ConfigVertoProfileParameter{Name: "order-first-" + suffix, Enabled: true, Parent: parent})
		second := insert(t, &altStruct.ConfigVertoProfileParameter{Name: "order-second-" + suffix, Enabled: true, Parent: parent})
		user := adminContext().User
		oldLookup := messageUserLookup
		messageUserLookup = func(*webStruct.MessageData) (*mainStruct.WebUser, webStruct.UserResponse) {
			return user, webStruct.UserResponse{}
		}
		t.Cleanup(func() { messageUserLookup = oldLookup })

		wsContext, client := testMessageHandlerContext(t)
		wsContext.SetUser(user)
		go wsContext.SendWaiter(nil)
		socketDone := make(chan struct{})
		go func() {
			defer close(socketDone)
			wsContext.ReadWaiter(messageHandler)
		}()
		defer func() {
			_ = wsContext.Close()
			<-socketDone
		}()

		gate, err := db.GetDB().Begin()
		if err != nil {
			t.Fatal(err)
		}
		defer gate.Rollback()
		var lockedID int64
		if err := gate.QueryRow("SELECT id FROM config_verto_profiles WHERE id = $1 FOR NO KEY UPDATE", parent.Id).Scan(&lockedID); err != nil {
			t.Fatal(err)
		}
		message := webStruct.Message{
			Event: eventVertoProfileParamMove,
			Data:  &webStruct.MessageData{Id: second, CurrentIndex: 1},
		}
		body, err := json.Marshal(message)
		if err != nil {
			t.Fatal(err)
		}
		postCtx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
		defer cancel()
		req := httptest.NewRequest(http.MethodPost, "/api/v1", bytes.NewReader(body)).WithContext(postCtx)
		recorder := httptest.NewRecorder()
		postDone := make(chan struct{})
		go func() {
			defer close(postDone)
			PostAPIRequest(recorder, req)
		}()
		select {
		case <-postDone:
		case <-time.After(3 * time.Second):
			_ = gate.Rollback()
			<-postDone
			t.Fatal("POST still waiting after its deadline")
		}
		var postResponse webStruct.UserResponse
		if err := json.Unmarshal(recorder.Body.Bytes(), &postResponse); err != nil {
			t.Fatal(err)
		}
		if recorder.Code != http.StatusOK || postResponse.ErrorCode != errorCodeRequestTimeout || postResponse.MessageType != message.Event {
			t.Fatalf("POST status = %d, response = %+v", recorder.Code, postResponse)
		}

		message.Data.RequestID = "verto-move-timeout"
		if err := client.SetReadDeadline(time.Now().Add(15 * time.Second)); err != nil {
			t.Fatal(err)
		}
		if err := client.WriteJSON(message); err != nil {
			t.Fatal(err)
		}
		var wsResponse webStruct.UserResponse
		if err := client.ReadJSON(&wsResponse); err != nil {
			t.Fatal(err)
		}
		if wsResponse.ErrorCode != errorCodeRequestTimeout || wsResponse.MessageType != message.Event ||
			wsResponse.RequestID != message.Data.RequestID {
			t.Fatalf("WebSocket timeout response = %+v", wsResponse)
		}

		for id, want := range map[int64]int64{first: 1, second: 2} {
			var position int64
			if err := db.GetDB().QueryRow("SELECT position FROM config_verto_profile_parameters WHERE id = $1", id).Scan(&position); err != nil {
				t.Fatal(err)
			}
			if position != want {
				t.Fatalf("position of row %d after timeouts = %d, want %d", id, position, want)
			}
		}
		if err := gate.Commit(); err != nil {
			t.Fatal(err)
		}

		message.Data.RequestID = "verto-move-retry"
		if err := client.WriteJSON(message); err != nil {
			t.Fatal(err)
		}
		response := readWSResponse(t, client)
		if response.Error != "" || response.MessageType != message.Event || response.RequestID != message.Data.RequestID {
			t.Fatalf("WebSocket retry response = %+v", response)
		}
		wire, err := json.Marshal(response.Data)
		if err != nil {
			t.Fatal(err)
		}
		var rows map[int64]altStruct.ConfigVertoProfileParameter
		if err := json.Unmarshal(wire, &rows); err != nil {
			t.Fatal(err)
		}
		if len(rows) != 2 || rows[first].Position != 2 || rows[second].Position != 1 {
			t.Fatalf("reordered Verto parameters = %+v", rows)
		}
	})
}
