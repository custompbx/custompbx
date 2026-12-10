//go:build integration

package main

import (
	"context"
	"custompbx/cfg"
	"custompbx/integrationtest"
	"custompbx/xmlcurl"
	"database/sql"
	"encoding/json"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"golang.org/x/crypto/bcrypt"
)

const startupChildEnv = "CUSTOMPBX_TEST_STARTUP_CHILD"

type startupChild struct {
	port       int
	configPath string
	logPath    string
	done       chan struct{}
	waitErr    error
}

func TestConcurrentStartupUsesMigratedSchema(t *testing.T) {
	if os.Getenv(startupChildEnv) == "1" {
		main()
		return
	}

	schema := integrationtest.NewPostgresSchema(t)
	database, err := sql.Open("postgres", schema.DSN)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	gate, err := database.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer gate.Rollback()
	// Hold the migration lock until both application processes are waiting on it.
	if _, err := gate.ExecContext(ctx, `SELECT pg_advisory_xact_lock(435092549)`); err != nil {
		t.Fatal(err)
	}

	var listeners []net.Listener
	for range 2 {
		listener, err := net.Listen("tcp4", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = listener.Close() })
		listeners = append(listeners, listener)
	}
	appName := "cpbx-concurrent-startup"
	children := make([]*startupChild, 0, len(listeners))
	for _, listener := range listeners {
		port := listener.Addr().(*net.TCPAddr).Port
		_ = listener.Close()
		children = append(children, startApplication(t, ctx, schema, appName, port))
	}
	waitUntil := func(stage string, ready func() bool) {
		t.Helper()
		ticker := time.NewTicker(50 * time.Millisecond)
		defer ticker.Stop()
		for {
			for _, child := range children {
				select {
				case <-child.done:
					logs, _ := os.ReadFile(child.logPath)
					t.Fatalf("CustomPBX exited during %s: %v\n%s", stage, child.waitErr, logs)
				default:
				}
			}
			if ready() {
				return
			}
			select {
			case <-ticker.C:
			case <-ctx.Done():
				for _, child := range children {
					logs, _ := os.ReadFile(child.logPath)
					t.Logf("CustomPBX on port %d: %s", child.port, logs)
				}
				t.Fatalf("timed out waiting for %s", stage)
			}
		}
	}
	waitUntil("both processes to reach the migration lock", func() bool {
		var waiting int
		err := database.QueryRowContext(ctx, `
			SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
			WHERE l.locktype = 'advisory' AND NOT l.granted AND a.application_name = $1`, appName,
		).Scan(&waiting)
		return err == nil && waiting == 2
	})
	if err := gate.Rollback(); err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Timeout: 250 * time.Millisecond}
	defer client.CloseIdleConnections()
	waitUntil("both application HTTP servers to start", func() bool {
		for _, child := range children {
			response, err := client.Get("http://127.0.0.1:" + strconv.Itoa(child.port) + "/healthz")
			if err != nil {
				return false
			}
			_ = response.Body.Close()
			if response.StatusCode != http.StatusOK {
				return false
			}
		}
		return true
	})

	var journalEntries, instanceCount, administrators int
	var hash string
	err = database.QueryRowContext(ctx, `
		SELECT (SELECT count(*) FROM schema_migrations WHERE version = 6),
		       (SELECT count(*) FROM fs_instances), count(*), COALESCE(max(key), '')
		FROM web_users WHERE login = 'admin'
	`).Scan(&journalEntries, &instanceCount, &administrators, &hash)
	if err != nil || journalEntries != 1 || instanceCount != 1 || administrators != 1 {
		t.Fatalf("startup journal entries=%d instances=%d administrators=%d error=%v", journalEntries, instanceCount, administrators, err)
	}
	var passwordFiles int
	for _, child := range children {
		path := filepath.Join(filepath.Dir(child.configPath), cfg.InitialAdminPasswordFile)
		password, err := os.ReadFile(path)
		if os.IsNotExist(err) {
			continue
		}
		if err != nil || bcrypt.CompareHashAndPassword([]byte(hash), []byte(strings.TrimSpace(string(password)))) != nil {
			t.Fatal("the initial administrator file does not match the saved administrator")
		}
		passwordFiles++
	}
	if passwordFiles != 1 {
		t.Fatalf("got %d initial administrator files, want one", passwordFiles)
	}
}

func startApplication(t *testing.T, ctx context.Context, schema integrationtest.PostgresSchema, appName string, port int) *startupChild {
	t.Helper()
	dir := t.TempDir()
	child := &startupChild{port: port, configPath: filepath.Join(dir, "config.json"), logPath: filepath.Join(dir, "startup.log"), done: make(chan struct{})}
	config, err := json.Marshal(cfg.GeneralCfg{
		Fs:      cfg.FreeSWITCH{Switchname: "startup-schema", Esl: cfg.Esl{Host: "127.0.0.1", Port: 1, Timeout: 1}},
		Web:     cfg.WebServer{Host: "127.0.0.1", Port: port, Route: "/ws"},
		XMLCurl: cfg.WebServer{Host: "127.0.0.1", Route: "/xml"},
		Db:      schema.Config,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(child.configPath, config, 0600); err != nil {
		t.Fatal(err)
	}
	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	logFile, err := os.Create(child.logPath)
	if err != nil {
		t.Fatal(err)
	}
	defer logFile.Close()
	command := exec.CommandContext(ctx, executable, "-test.run=^TestConcurrentStartupUsesMigratedSchema$")
	command.Dir = dir
	command.Env = append(os.Environ(), startupChildEnv+"=1", "CUSTOMPBX_CONFIG="+child.configPath,
		"PGOPTIONS="+schema.PGOptions, "PGAPPNAME="+appName, xmlcurl.PasswordEnv+"=", xmlcurl.TrustedHostEnv+"=")
	command.Stdout, command.Stderr = logFile, logFile
	if err := command.Start(); err != nil {
		t.Fatal(err)
	}
	go func() {
		child.waitErr = command.Wait()
		close(child.done)
	}()
	t.Cleanup(func() {
		_ = command.Process.Kill()
		<-child.done
	})
	return child
}
