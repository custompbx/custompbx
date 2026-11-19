//go:build integration

package db

import (
	"database/sql"
	"os"
	"slices"
	"testing"
)

func TestGetDirectoryVariableNamesScopesDomainAndExtensionVariables(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	// Temporary tables and the lookup must use the same connection.
	conn.SetMaxOpenConns(1)
	previous := db
	db = conn
	t.Cleanup(func() {
		db = previous
		_ = conn.Close()
	})
	_, err = conn.Exec(`
		CREATE TEMP TABLE directory_domains (id bigint, parent_id bigint);
		CREATE TEMP TABLE directory_domain_users (id bigint, parent_id bigint);
		CREATE TEMP TABLE directory_domain_variables (name text, parent_id bigint);
		CREATE TEMP TABLE directory_domain_user_variables (name text, parent_id bigint);
		INSERT INTO directory_domains VALUES (1, 10), (2, 10), (3, 20);
		INSERT INTO directory_domain_users VALUES (11, 2), (21, 3);
		INSERT INTO directory_domain_variables VALUES ('domain_setting', 1), ('shared_setting', 2), ('other_domain', 3);
		INSERT INTO directory_domain_user_variables VALUES ('user_setting', 11), ('shared_setting', 11), ('other_user', 21);
	`)
	if err != nil {
		t.Fatal(err)
	}

	got, err := GetDirectoryVariableNames(10)
	want := []string{"domain_setting", "shared_setting", "user_setting"}
	if err != nil || !slices.Equal(got, want) {
		t.Fatalf("got %v, %v; want %v", got, err, want)
	}
	empty, err := GetDirectoryVariableNames(99)
	if err != nil || empty == nil || len(empty) != 0 {
		t.Fatalf("expected an empty list, got %v, %v", empty, err)
	}
}
