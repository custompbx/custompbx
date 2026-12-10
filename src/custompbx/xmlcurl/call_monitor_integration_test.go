//go:build integration

package xmlcurl

import (
	"custompbx/cache"
	"custompbx/db"
	"custompbx/mainStruct"
	"custompbx/pbxcache"
	"encoding/xml"
	"errors"
	"os"
	"testing"

	"github.com/google/uuid"
)

func TestMonitorCallWithNoConfiguredDialplanContext(t *testing.T) {
	if os.Getenv("TEST_DATABASE_DSN") == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	db.DBConnect()
	database := db.GetDB()
	t.Cleanup(func() { _ = database.Close() })
	if err := db.Ping(t.Context()); err != nil {
		t.Fatal(err)
	}
	database.SetMaxOpenConns(1)
	hash := db.HashToken("monitor-test-session")
	_, err := database.ExecContext(t.Context(), `
		CREATE TEMP TABLE fs_instances (
			id bigint, instance_name text, host text, port int, auth text, token text, description text, enabled boolean,
			display_name text DEFAULT '', accent text DEFAULT ''
		);
		CREATE TEMP TABLE web_users (id bigint, instance_id bigint, group_id int, enabled boolean);
		CREATE TEMP TABLE web_users_tokens (user_id bigint, token_hash text, expires_at timestamp);
		INSERT INTO fs_instances (id, instance_name, host, port, auth, token, description, enabled)
		VALUES (11, 'monitor-switch', '127.0.0.1', 8080, '', '', '', true);
		INSERT INTO web_users VALUES (21, 11, 1, true), (22, 12, 1, true);
	`)
	if err != nil {
		t.Fatal(err)
	}
	_, err = database.ExecContext(t.Context(), `
		INSERT INTO web_users_tokens VALUES (21, $1, now() + interval '1 minute'), (22, $2, now() + interval '1 minute')
	`, hash, db.HashToken("other-instance"))
	if err != nil {
		t.Fatal(err)
	}
	cache.SetCurrentInstanceName("monitor-switch")
	cache.InitCache()
	pbxcache.InitCacheObjects()
	channelID := uuid.New()
	pbxcache.GetChannelsCache().Set(&mainStruct.Channel{Uuid: channelID.String()})
	const contextWithoutRules = "operator-context"
	if got := pbxcache.GetContextByName(contextWithoutRules); got != nil {
		t.Fatal("test requires a context without configured dialplan")
	}
	if _, err := PrepareCallMonitor(t.Context(), channelID, 22, db.HashToken("other-instance")); !errors.Is(err, ErrMonitorAccess) {
		t.Fatalf("unexpected permission result for another instance: %v", err)
	}
	if _, err := PrepareCallMonitor(t.Context(), uuid.New(), 21, hash); !errors.Is(err, ErrMonitorCallEnded) {
		t.Fatalf("unexpected result for a finished call: %v", err)
	}

	request := func(destination string) mainStruct.Context {
		t.Helper()
		result := Dialplan(t.Context(), map[string]string{
			postCallerContext:           contextWithoutRules,
			"Caller-Destination-Number": destination,
		}, nil)
		var document Document
		if err := xml.Unmarshal(result, &document); err != nil {
			t.Fatal(err)
		}
		if len(document.Section) != 1 || document.Section[0].Context == nil {
			t.Fatal("system monitoring did not return a dialplan context")
		}
		return *document.Section[0].Context
	}

	destination, err := PrepareCallMonitor(t.Context(), channelID, 21, hash)
	if err != nil {
		t.Fatal(err)
	}
	result := request(destination)
	actions := result.XMLExtension.XMLCondition.XMLAction
	if result.Name != contextWithoutRules || len(actions) != 5 ||
		actions[3].Application != "answer" || actions[4].Application != "eavesdrop" || actions[4].Data != channelID.String() {
		t.Fatalf("unexpected system call actions: %+v", actions)
	}
	if actions := request(destination).XMLExtension.XMLCondition.XMLAction; len(actions) != 1 || actions[0].Application != "hangup" {
		t.Fatalf("a consumed monitoring request did not end the call: %+v", actions)
	}

	destination, err = PrepareCallMonitor(t.Context(), channelID, 21, hash)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = database.ExecContext(t.Context(), "DELETE FROM web_users_tokens WHERE user_id = 21"); err != nil {
		t.Fatal(err)
	}
	if actions := request(destination).XMLExtension.XMLCondition.XMLAction; len(actions) != 1 || actions[0].Application != "hangup" {
		t.Fatalf("a call from a revoked session was not ended: %+v", actions)
	}
}
