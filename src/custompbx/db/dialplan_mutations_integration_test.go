//go:build integration

package db

import (
	"database/sql"
	"os"
	"strconv"
	"testing"
	"time"

	_ "github.com/lib/pq"
)

func TestDialplanContextMutationLifecycle(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	if err = conn.Ping(); err != nil {
		t.Fatal(err)
	}
	db = conn
	InitRootDB()
	InitDialplanDB()

	suffix := strconv.FormatInt(time.Now().UnixNano(), 36)
	instanceID, err := SetFSInstance("dialplan-mutation-" + suffix)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec("DELETE FROM fs_instances WHERE id = $1", instanceID)
	})

	contextID, err := SetContext("context-"+suffix, instanceID)
	if err != nil {
		t.Fatal(err)
	}
	updatedName := "context-updated-" + suffix
	if err = RenameContext(contextID, updatedName); err != nil {
		t.Fatal(err)
	}
	var gotName string
	if err = db.QueryRow("SELECT name FROM dialplan_contexts WHERE id = $1", contextID).Scan(&gotName); err != nil {
		t.Fatal(err)
	}
	if gotName != updatedName {
		t.Fatalf("updated context name = %q, want %q", gotName, updatedName)
	}
	if err = DeleteContext(contextID); err != nil {
		t.Fatal(err)
	}
	var count int
	if err = db.QueryRow("SELECT count(*) FROM dialplan_contexts WHERE id = $1", contextID).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatalf("deleted context %d remains", contextID)
	}
}
