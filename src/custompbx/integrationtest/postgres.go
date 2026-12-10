//go:build integration

package integrationtest

import (
	"context"
	"custompbx/cfg"
	"database/sql"
	"net/url"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/lib/pq"
)

type PostgresSchema struct {
	DSN       string
	Config    cfg.Database
	PGOptions string
}

// NewPostgresSchema gives integration tests an empty schema without touching other tests' tables.
func NewPostgresSchema(t *testing.T) PostgresSchema {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	uri, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	port := 5432
	if uri.Port() != "" {
		port, err = strconv.Atoi(uri.Port())
		if err != nil {
			t.Fatal(err)
		}
	}
	password, _ := uri.User.Password()
	database, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	schema := "cpbx_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	schemaSQL := pq.QuoteIdentifier(schema)
	if _, err := database.ExecContext(t.Context(), "CREATE SCHEMA "+schemaSQL); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := database.ExecContext(ctx, "DROP SCHEMA "+schemaSQL+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	params := uri.Query()
	params.Set("search_path", schema)
	uri.RawQuery = params.Encode()
	return PostgresSchema{
		DSN:       uri.String(),
		Config:    cfg.Database{Name: strings.TrimPrefix(uri.Path, "/"), Host: uri.Hostname(), Port: port, User: uri.User.Username(), Pass: password},
		PGOptions: "-c search_path=" + schema,
	}
}
