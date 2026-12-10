//go:build integration

package cdrDb

import (
	"context"
	"custompbx/cache"
	"custompbx/db"
	"custompbx/mainStruct"
	"custompbx/webcache"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestCDRSourceSwitchesWithoutMixingPoolsAndColumns(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(admin.Close)
	newSchema := func() (string, string) {
		t.Helper()
		name := "cdr_" + strings.ReplaceAll(uuid.NewString(), "-", "")
		schema := pgx.Identifier{name}.Sanitize()
		if _, err := admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if _, err := admin.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE"); err != nil {
				t.Error(err)
			}
		})
		uri, err := url.Parse(dsn)
		if err != nil {
			t.Fatal(err)
		}
		params := uri.Query()
		params.Set("search_path", name)
		uri.RawQuery = params.Encode()
		return schema, uri.String()
	}
	oldSchema, oldDSN := newSchema()
	newSchemaName, newDSN := newSchema()
	if _, err := admin.Exec(ctx, "CREATE TABLE "+oldSchema+".old_cdr (id bigint, old_number text); INSERT INTO "+oldSchema+".old_cdr VALUES (1, '1001')"); err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Exec(ctx, `CREATE TABLE `+newSchemaName+`."Calls" (id bigint, "NewNumber" text); INSERT INTO `+newSchemaName+`."Calls" VALUES (2, '2002')`); err != nil {
		t.Fatal(err)
	}

	db.DBConnect()
	metadata := db.GetDB()
	t.Cleanup(func() { _ = metadata.Close() })
	metadata.SetMaxOpenConns(1)
	if _, err := metadata.ExecContext(ctx, `
		CREATE TEMP TABLE fs_instances (id bigint, instance_name text, host text, port int, auth text, token text, description text,
			enabled boolean, display_name text DEFAULT '', accent text DEFAULT '');
		CREATE TEMP TABLE web_settings (param_name text, param_value text, instance_id bigint, UNIQUE (param_name, instance_id));
		CREATE TEMP TABLE configurations_list (id bigint, name text, parent_id bigint);
		CREATE TEMP TABLE config_cdr_pg_csv_setting (parent_id bigint, param_name text, param_value text, enabled boolean);
		CREATE TEMP TABLE config_cdr_pg_csv_schema (id bigint, position bigint, parent_id bigint, column_name text, var text, enabled boolean);
		CREATE TEMP TABLE config_odbc_cdr_settings (parent_id bigint, param_name text, param_value text, enabled boolean);
		CREATE TEMP TABLE config_odbc_cdr_tables (id bigint, parent_id bigint, name text, enabled boolean);
		CREATE TEMP TABLE config_odbc_cdr_tables_fields (id bigint, position bigint, parent_id bigint, name text, chan_var_name text, enabled boolean);
		INSERT INTO fs_instances (id, instance_name, host, port, auth, token, description, enabled)
		VALUES (11, 'cdr-source-test', '', 0, '', '', '', true);
		INSERT INTO configurations_list VALUES (21, 'cdr_pg_csv.conf', 11), (22, 'odbc_cdr.conf', 11);
		INSERT INTO config_cdr_pg_csv_setting VALUES (21, 'db-table', 'old_cdr', true);
		INSERT INTO config_cdr_pg_csv_schema VALUES (1, 1, 21, '', 'id', true), (2, 2, 21, 'old_number', 'old_number', true);
		INSERT INTO config_odbc_cdr_tables VALUES (31, 22, '"Calls"', true);
		INSERT INTO config_odbc_cdr_tables_fields VALUES (1, 1, 31, 'id', '', true), (2, 2, 31, '"NewNumber"', '', true);
	`); err != nil {
		t.Fatal(err)
	}
	if _, err := metadata.ExecContext(ctx, "INSERT INTO config_cdr_pg_csv_setting VALUES (21, 'db-info', $1, true)", oldDSN); err != nil {
		t.Fatal(err)
	}
	if _, err := metadata.ExecContext(ctx, "INSERT INTO config_odbc_cdr_settings VALUES (22, 'odbc-dsn', $1, true)", newDSN); err != nil {
		t.Fatal(err)
	}
	cache.SetCurrentInstanceName("cdr-source-test")
	cache.InitCache()
	webcache.InitCacheObjects()
	t.Cleanup(func() {
		if activeSource != nil {
			activeSource.pool.Close()
			activeSource = nil
		}
	})

	expectRecord := func(column, value string, filters []mainStruct.Filter) {
		t.Helper()
		rows, total, err := GetList(ctx, 10, 0, filters, mainStruct.Order{Fields: []string{column}})
		if err != nil || len(rows) != 1 || total != 1 || rows[0][column] != value {
			t.Fatalf("expected %s=%s, got rows %v, total %d, error %v", column, value, rows, total, err)
		}
	}
	expectRecord("old_number", "1001", nil)
	oldSource, oldConn, err := acquireSource(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer oldConn.Release()

	// An invalid table must be rejected before the new schema becomes active.
	if err := webcache.SaveWebSettings(ctx, map[string]string{webcache.CdrModule: "odbc_cdr", webcache.CdrTable: "missing"}, 11); err != nil {
		t.Fatal(err)
	}
	if rows, _, err := GetList(ctx, 10, 0, nil, mainStruct.Order{}); err == nil || rows != nil || activeSource != oldSource {
		t.Fatal("an incomplete source became active or returned records from the old source")
	}
	if err := webcache.SaveWebSettings(ctx, map[string]string{webcache.CdrModule: "odbc_cdr", webcache.CdrTable: `"Calls"`}, 11); err != nil {
		t.Fatal(err)
	}
	invalidDSN, err := url.Parse(newDSN)
	if err != nil {
		t.Fatal(err)
	}
	invalidDSN.Path = "/missing_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	setODBCConnection := func(value string) {
		t.Helper()
		if _, err := metadata.ExecContext(ctx, `UPDATE config_odbc_cdr_settings SET param_value = $1 WHERE param_name = 'odbc-dsn'`, value); err != nil {
			t.Fatal(err)
		}
	}
	setODBCConnection(invalidDSN.String())
	if _, _, err := GetList(ctx, 10, 0, nil, mainStruct.Order{}); err == nil || activeSource != oldSource {
		t.Fatal("an unreachable database became active")
	}
	setODBCConnection(newDSN)
	expectRecord("NewNumber", "2002", []mainStruct.Filter{{Field: "NewNumber", Operand: "=", FieldValue: "2002"}})
	newSource := activeSource
	if newSource.pool == oldSource.pool {
		t.Fatal("the new connection settings reused the old pool")
	}
	rows, _, err := selectCDRPage(ctx, oldConn, oldSource.table, oldSource.fields, 10, 0, nil, mainStruct.Order{})
	if err != nil || len(rows) != 1 || rows[0]["old_number"] != "1001" {
		t.Fatalf("an in-flight request lost its original source: rows=%v error=%v", rows, err)
	}
	oldConn.Release()

	if _, err := metadata.ExecContext(ctx, `UPDATE config_odbc_cdr_tables_fields SET name = 'missing_column' WHERE id = 2`); err != nil {
		t.Fatal(err)
	}
	if _, _, err := GetList(ctx, 10, 0, nil, mainStruct.Order{}); err == nil || activeSource != newSource {
		t.Fatal("an incompatible column list became active")
	}
	if _, err := metadata.ExecContext(ctx, `UPDATE config_odbc_cdr_tables_fields SET enabled = false WHERE id = 2`); err != nil {
		t.Fatal(err)
	}
	result, total, err := GetList(ctx, 10, 0, nil, mainStruct.Order{})
	if err != nil || len(result) != 1 || total != 1 || result[0]["NewNumber"] != nil || activeSource.pool != newSource.pool {
		t.Fatalf("schema-only change did not take effect on the existing pool: rows=%v total=%d error=%v", result, total, err)
	}
	if _, err := admin.Exec(ctx, `CREATE TABLE `+oldSchema+`."Calls" (id bigint); INSERT INTO `+oldSchema+`."Calls" VALUES (3)`); err != nil {
		t.Fatal(err)
	}
	setODBCConnection(oldDSN)
	result, total, err = GetList(ctx, 10, 0, nil, mainStruct.Order{})
	if err != nil || len(result) != 1 || total != 1 || result[0]["id"] != int64(3) || activeSource.pool == newSource.pool {
		t.Fatalf("connection-only change did not replace the pool: rows=%v total=%d error=%v", result, total, err)
	}
}
