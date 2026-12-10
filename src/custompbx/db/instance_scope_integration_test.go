//go:build integration

package db

import (
	"custompbx/cfg"
	"custompbx/integrationtest"
	"database/sql"
	"errors"
	"testing"
)

func TestScopedDatabaseRejectsForeignRowsAndParents(t *testing.T) {
	schema := integrationtest.NewPostgresSchema(t)
	t.Setenv("PGOPTIONS", schema.PGOptions)
	previousConfig, previousDB, previousData := cfg.CustomPbx.Db, db, dataDB
	cfg.CustomPbx.Db = schema.Config
	DBConnect()
	t.Cleanup(func() {
		if dataDB != nil && dataDB != previousData {
			_ = dataDB.Close()
		}
		_ = db.Close()
		cfg.CustomPbx.Db, db, dataDB = previousConfig, previousDB, previousData
	})
	ctx := t.Context()
	for _, name := range []string{"office-scope", "backup-scope"} {
		if _, err := Migrate(ctx, name); err != nil {
			t.Fatal(err)
		}
	}
	var office, backup, officeProfile, backupProfile int64
	if err := db.QueryRowContext(ctx, `SELECT id FROM fs_instances WHERE instance_name = 'office-scope'`).Scan(&office); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRowContext(ctx, `SELECT id FROM fs_instances WHERE instance_name = 'backup-scope'`).Scan(&backup); err != nil {
		t.Fatal(err)
	}
	insert := func(id int64, profileID *int64) {
		t.Helper()
		if err := db.QueryRowContext(ctx, `
			WITH config AS (INSERT INTO configurations_list (parent_id, position, name, description)
				VALUES ($1, 1, 'sofia.conf', '') RETURNING id)
			INSERT INTO config_sofia_profiles (parent_id, position, param_name, description)
			SELECT id, 1, 'internal', '' FROM config RETURNING id
		`, id).Scan(profileID); err != nil {
			t.Fatal(err)
		}
	}
	insert(office, &officeProfile)
	insert(backup, &backupProfile)
	if err := InitInstanceData(ctx, office, true); err != nil {
		t.Fatal(err)
	}
	scoped := DataDB()
	var name string
	if err := scoped.QueryRowContext(ctx, `SELECT param_name FROM config_sofia_profiles WHERE id = $1`, backupProfile).Scan(&name); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("read a foreign profile: %q, %v", name, err)
	}
	update, err := scoped.ExecContext(ctx, `UPDATE config_sofia_profiles SET param_name = 'first' WHERE id = $1`, officeProfile)
	if err != nil {
		t.Fatal(err)
	}
	if count, err := update.RowsAffected(); err != nil || count != 1 {
		t.Fatalf("local update affected %d rows: %v", count, err)
	}
	update, err = scoped.ExecContext(ctx, `UPDATE config_sofia_profiles SET param_name = 'foreign' WHERE id = $1`, backupProfile)
	if err != nil {
		t.Fatal(err)
	}
	if count, err := update.RowsAffected(); err != nil || count != 0 {
		t.Fatalf("foreign update affected %d rows: %v", count, err)
	}
	if _, err := scoped.ExecContext(ctx, `INSERT INTO config_sofia_profile_parameters
		(parent_id, position, param_name) VALUES ($1, 1, 'sip-port')`, backupProfile); err == nil {
		t.Fatal("foreign parent accepted by scoped insertion")
	}
	if err := scoped.QueryRowContext(ctx, `INSERT INTO agents (name, type, status, state)
		VALUES ('test-agent', 'callback', 'Available', 'Waiting') RETURNING pbx_instance_id`).Scan(&backup); err != nil || backup != office {
		t.Fatalf("callcenter row has owner %d, want %d: %v", backup, office, err)
	}
}
