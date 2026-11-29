//go:build integration

package web

import (
	"custompbx/altStruct"
	"custompbx/cfg"
	"custompbx/daemonCache"
	"custompbx/db"
	"custompbx/intermediateDB"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"encoding/json"
	"net/url"
	"os"
	"strconv"
	"testing"
	"time"
)

func TestSofiaParameterUpdatesReturnSavedRow(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	database, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	port, err := strconv.Atoi(database.Port())
	if err != nil {
		t.Fatal(err)
	}
	password, _ := database.User.Password()
	originalConfig, originalState := cfg.CustomPbx.Db, *daemonCache.Snapshot()
	cfg.CustomPbx.Db = cfg.Database{
		Name: database.Path[1:], Host: database.Hostname(), Port: port,
		User: database.User.Username(), Pass: password,
	}
	db.DBConnect()
	t.Cleanup(func() {
		_ = db.GetDB().Close()
		cfg.CustomPbx.Db = originalConfig
		daemonCache.SetState(originalState)
	})
	if err := db.GetDB().Ping(); err != nil {
		t.Fatal(err)
	}
	db.InitRootDB()
	intermediateDB.InitDirectoryDB()
	intermediateDB.InitConfDB()

	suffix := strconv.FormatInt(time.Now().UnixNano(), 36)
	instanceID, err := db.SetFSInstance("sofia-returning-" + suffix)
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

	tests := []struct {
		event    string
		parentID int64
		newRow   func(name string) interface{}
	}{
		{eventSofiaGlobalSettingUpdate, module.Id, func(name string) interface{} {
			return &altStruct.ConfigSofiaGlobalSetting{Name: name, Value: "old", Enabled: true, Description: "keep me", Parent: module}
		}},
		{eventSofiaProfileParamUpdate, profile.Id, func(name string) interface{} {
			return &altStruct.ConfigSofiaProfileParameter{Name: name, Value: "old", Enabled: true, Description: "keep me", Parent: profile}
		}},
		{eventSofiaGatewayParamUpdate, gateway.Id, func(name string) interface{} {
			return &altStruct.ConfigSofiaProfileGatewayParameter{Name: name, Value: "old", Enabled: true, Description: "keep me", Parent: gateway}
		}},
	}
	for _, tt := range tests {
		t.Run(tt.event, func(t *testing.T) {
			item := tt.newRow("original-" + suffix)
			id := insert(t, item)
			conflictingName := "existing-" + suffix
			insert(t, tt.newRow(conflictingName))
			context := adminContext()
			save := func(name, value string) webStruct.UserResponse {
				t.Helper()
				data := messageData(context, tt.event)
				data.Param = webStruct.Param{Id: id, Name: name, Value: value}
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
				Description string
				Enabled     bool
				Position    int64
				Parent      struct{ Id int64 }
			}
			if err := json.Unmarshal(wire, &saved); err != nil {
				t.Fatal(err)
			}
			if saved.Id != id || saved.Name != savedName || saved.Value != "new" ||
				saved.Description != "keep me" || !saved.Enabled || saved.Position != 1 || saved.Parent.Id != tt.parentID {
				t.Fatalf("returned Sofia parameter = %+v", saved)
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
}
