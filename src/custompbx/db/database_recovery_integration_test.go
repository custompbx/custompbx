//go:build integration

package db

import (
	"database/sql"
	"os"
	"testing"
	"time"

	_ "github.com/lib/pq"
)

// TestPostgreSQLConnectionRecoversAfterBackendTermination verifies the
// database/sql path used by CustomPBX can replace a connection that PostgreSQL
// drops. This catches recovery regressions without restarting the shared test
// database or requiring Docker control from inside the test container.
func TestPostgreSQLConnectionRecoversAfterBackendTermination(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}

	client, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = client.Close() })
	client.SetMaxOpenConns(1)
	client.SetMaxIdleConns(1)
	if err = client.Ping(); err != nil {
		t.Fatal(err)
	}

	admin, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = admin.Close() })
	if err = admin.Ping(); err != nil {
		t.Fatal(err)
	}

	var backendPID int
	if err = client.QueryRow(`SELECT pg_backend_pid()`).Scan(&backendPID); err != nil {
		t.Fatal(err)
	}
	var terminated bool
	if err = admin.QueryRow(`SELECT pg_terminate_backend($1)`, backendPID).Scan(&terminated); err != nil {
		t.Fatal(err)
	}
	if !terminated {
		t.Fatalf("PostgreSQL did not terminate backend %d", backendPID)
	}

	deadline := time.Now().Add(5 * time.Second)
	for {
		var recoveredPID int
		err = client.QueryRow(`SELECT pg_backend_pid()`).Scan(&recoveredPID)
		if err == nil && recoveredPID != backendPID {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("database connection did not recover after terminating backend %d: %v", backendPID, err)
		}
		time.Sleep(50 * time.Millisecond)
	}
}
