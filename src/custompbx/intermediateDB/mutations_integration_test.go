//go:build integration

package intermediateDB

import (
	"custompbx/altStruct"
	"custompbx/cfg"
	"custompbx/daemonCache"
	"custompbx/db"
	"custompbx/mainStruct"
	"fmt"
	"net/url"
	"os"
	"strconv"
	"testing"
	"time"
)

func TestConfigurationMutationLifecycles(t *testing.T) {
	configureIntegrationDatabase(t)
	db.InitRootDB()
	InitDirectoryDB()
	InitConfDB()

	suffix := strconv.FormatInt(time.Now().UnixNano(), 36)
	instanceID, err := db.SetFSInstance("mutation-" + suffix)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = db.GetDB().Exec("DELETE FROM fs_instances WHERE id = $1", instanceID)
	})
	instance := &mainStruct.FsInstance{Id: instanceID}

	t.Run("directory", func(t *testing.T) {
		item := &altStruct.DirectoryDomain{Name: "dir-" + suffix, Enabled: true, Parent: instance}
		assertORMMutationLifecycle(t, item, "directory_domains", "name", "dir-updated-"+suffix)
	})

	for _, tc := range []struct {
		name       string
		moduleName string
		newItem    func(*altStruct.ConfigurationsList) namedEnabledItem
		table      string
		column     string
	}{
		{
			name:       "acl",
			moduleName: mainStruct.ConfAcl,
			newItem: func(parent *altStruct.ConfigurationsList) namedEnabledItem {
				return &altStruct.ConfigAclList{Name: "acl-" + suffix, Default: "deny", Enabled: true, Parent: parent}
			},
			table: "config_acl_lists", column: "list_name",
		},
		{
			name:       "callcenter",
			moduleName: mainStruct.ConfCallcenter,
			newItem: func(parent *altStruct.ConfigurationsList) namedEnabledItem {
				return &altStruct.ConfigCallcenterQueue{Name: "queue-" + suffix, Enabled: true, Parent: parent}
			},
			table: "config_callcenter_queues", column: "queue_name",
		},
		{
			name:       "sofia",
			moduleName: mainStruct.ConfSofia,
			newItem: func(parent *altStruct.ConfigurationsList) namedEnabledItem {
				return &altStruct.ConfigSofiaProfile{Name: "sofia-" + suffix, Enabled: true, Parent: parent}
			},
			table: "config_sofia_profiles", column: "param_name",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			parent := &altStruct.ConfigurationsList{
				Name:    tc.moduleName + "-" + suffix,
				Module:  tc.moduleName,
				Enabled: true,
				Parent:  instance,
			}
			parentID, insertErr := InsertItem(parent)
			if insertErr != nil {
				t.Fatal(insertErr)
			}
			parent.Id = parentID
			item := tc.newItem(parent)
			assertORMMutationLifecycle(t, item, tc.table, tc.column, tc.name+"-updated-"+suffix)
		})
	}
}

type namedEnabledItem interface {
	GetTableName() string
}

func assertORMMutationLifecycle(t *testing.T, item namedEnabledItem, table, nameColumn, updatedName string) {
	t.Helper()
	id, err := InsertItem(item)
	if err != nil {
		t.Fatal(err)
	}
	setMutationIdentity(item, id, updatedName, false)
	if _, err = UpdateFunc(item, []string{"Name", "Enabled"}); err != nil {
		t.Fatal(err)
	}

	query := fmt.Sprintf("SELECT %s, enabled FROM %s WHERE id = $1", nameColumn, table)
	var gotName string
	var gotEnabled bool
	if err = db.GetDB().QueryRow(query, id).Scan(&gotName, &gotEnabled); err != nil {
		t.Fatal(err)
	}
	if gotName != updatedName || gotEnabled {
		t.Fatalf("updated row = (%q, %t), want (%q, false)", gotName, gotEnabled, updatedName)
	}

	if err = DeleteById(item); err != nil {
		t.Fatal(err)
	}
	var count int
	if err = db.GetDB().QueryRow(fmt.Sprintf("SELECT count(*) FROM %s WHERE id = $1", table), id).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatalf("deleted row %d remains in %s", id, table)
	}
}

func setMutationIdentity(item namedEnabledItem, id int64, name string, enabled bool) {
	switch value := item.(type) {
	case *altStruct.DirectoryDomain:
		value.Id, value.Name, value.Enabled = id, name, enabled
	case *altStruct.ConfigAclList:
		value.Id, value.Name, value.Enabled = id, name, enabled
	case *altStruct.ConfigCallcenterQueue:
		value.Id, value.Name, value.Enabled = id, name, enabled
	case *altStruct.ConfigSofiaProfile:
		value.Id, value.Name, value.Enabled = id, name, enabled
	}
}

func configureIntegrationDatabase(t *testing.T) {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	password, _ := u.User.Password()
	port, err := strconv.Atoi(u.Port())
	if err != nil {
		t.Fatal(err)
	}
	cfg.CustomPbx.Db = cfg.Database{
		Name: u.Path[1:], Host: u.Hostname(), Port: port,
		User: u.User.Username(), Pass: password,
	}
	daemonCache.SetState(mainStruct.DaemonState{})
	db.DBConnect()
	if err = db.GetDB().Ping(); err != nil {
		t.Fatal(err)
	}
}
