package db

import (
	"context"
	"custompbx/cfg"
	"custompbx/mainStruct"
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
)

type schemaMigration struct {
	version int
	name    string
	apply   func(context.Context, *sql.Tx) error
}

// Keep applied migrations in order with their original IDs, names, and SQL.
// All schema changes, including changes to CustomORM models, get a new migration.
var schemaMigrations = []schemaMigration{
	{1, "scope web data to FreeSWITCH instances", migrateWebInstanceOwnership},
	{2, "update CDR pg_csv schema", migrateCDRPgCsvSchema},
	{3, "allow Verto bindings with different security modes", migrateVertoProfileParameters},
	{4, "add web user locales", migrateWebUserLocales},
	{5, "hash legacy web user tokens", migrateWebUserTokens},
	{6, "create baseline application schema", createBaselineSchema},
	{7, "add instance presentation and access grants", createInstanceCatalogSchema},
	{8, "isolate instance resources and extend access grants", createInstanceScope},
	{9, "scope administrator accounts and map instance phones", createInstancePhoneMappings},
}

//go:embed schema/0006_baseline.sql
var baselineSchemaSQL string

func createBaselineSchema(ctx context.Context, tx *sql.Tx) error {
	_, err := tx.ExecContext(ctx, baselineSchemaSQL)
	return err
}

//go:embed schema/0007_instance_catalog.sql
var instanceCatalogSQL string

func createInstanceCatalogSchema(ctx context.Context, tx *sql.Tx) error {
	_, err := tx.ExecContext(ctx, instanceCatalogSQL)
	return err
}

//go:embed schema/0008_instance_scope.sql
var instanceScopeSQL string

func createInstanceScope(ctx context.Context, tx *sql.Tx) error {
	if _, err := tx.ExecContext(ctx, instanceScopeSQL); err != nil {
		return err
	}
	return installResourcePolicies(ctx, tx)
}

//go:embed schema/0009_instance_phones.sql
var instancePhonesSQL string

func createInstancePhoneMappings(ctx context.Context, tx *sql.Tx) error {
	_, err := tx.ExecContext(ctx, instancePhonesSQL)
	return err
}

// Migrate upgrades the CustomPBX PostgreSQL database before caches and servers
// start. The journal and all pending changes commit together.
func Migrate(ctx context.Context, switchName string) (int, error) {
	return runMigrations(ctx, db, switchName)
}

func runMigrations(ctx context.Context, database *sql.DB, switchName string) (int, error) {
	return runMigrationPlan(ctx, database, switchName, schemaMigrations)
}

func runMigrationPlan(ctx context.Context, database *sql.DB, switchName string, plan []schemaMigration) (int, error) {
	if switchName == "" {
		return 0, errors.New("FreeSWITCH instance name is required")
	}
	tx, err := database.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return 0, fmt.Errorf("begin migrations: %w", err)
	}
	defer tx.Rollback()

	// A database-wide lock lets concurrent starts observe the previous commit.
	// Use a stable key distinct from the initial administrator lock.
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(435092549)`); err != nil {
		return 0, fmt.Errorf("lock schema migrations: %w", err)
	}

	exists, err := migrationTableExists(ctx, tx, "schema_migrations")
	if err != nil {
		return 0, fmt.Errorf("check schema migration journal: %w", err)
	}
	if !exists {
		if _, err := tx.ExecContext(ctx, `
			CREATE TABLE schema_migrations (
				version integer PRIMARY KEY,
				name text NOT NULL,
				applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
			);
		`); err != nil {
			return 0, fmt.Errorf("create schema migration journal: %w", err)
		}
	}
	applied, err := appliedMigrationCount(ctx, tx, plan)
	if err != nil {
		return 0, err
	}

	if applied == 0 {
		if _, err := tx.ExecContext(ctx, createInstancesTableSQL); err != nil {
			return 0, fmt.Errorf("initialize FreeSWITCH instances: %w", err)
		}
	}
	instanceID, err := migrationInstanceID(ctx, tx, switchName)
	if err != nil {
		return 0, fmt.Errorf("register FreeSWITCH instance: %w", err)
	}

	for _, migration := range plan[applied:] {
		if err := migration.apply(ctx, tx); err != nil {
			return 0, fmt.Errorf("schema migration %d (%s): %w", migration.version, migration.name, err)
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO schema_migrations(version, name) VALUES ($1, $2)`,
			migration.version, migration.name); err != nil {
			return 0, fmt.Errorf("record schema migration %d: %w", migration.version, err)
		}
	}

	// The web interface still reads the application version for its instance.
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO web_settings(param_name, param_value, instance_id) VALUES ($1, $2, $3)
		ON CONFLICT (param_name, instance_id) DO UPDATE SET param_value = EXCLUDED.param_value
		WHERE web_settings.param_value IS DISTINCT FROM EXCLUDED.param_value
	`, mainStruct.CustomPBXVersion, mainStruct.Version, instanceID); err != nil {
		return 0, fmt.Errorf("save CustomPBX application version: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return 0, fmt.Errorf("commit migrations: %w", err)
	}
	return len(plan) - applied, nil
}

func appliedMigrationCount(ctx context.Context, tx *sql.Tx, plan []schemaMigration) (int, error) {
	rows, err := tx.QueryContext(ctx, `SELECT version, name FROM schema_migrations ORDER BY version`)
	if err != nil {
		return 0, fmt.Errorf("read schema migration journal: %w", err)
	}
	defer rows.Close()

	var applied int
	for rows.Next() {
		var version int
		var name string
		if err := rows.Scan(&version, &name); err != nil {
			return 0, fmt.Errorf("read schema migration: %w", err)
		}
		if applied >= len(plan) || version > plan[len(plan)-1].version {
			return 0, fmt.Errorf("database has newer schema migration %d (%s)", version, name)
		}
		expected := plan[applied]
		if version != expected.version || name != expected.name {
			return 0, fmt.Errorf("unexpected schema migration %d (%s), expected %d (%s)", version, name, expected.version, expected.name)
		}
		applied++
	}
	if err := rows.Err(); err != nil {
		return 0, fmt.Errorf("read schema migration journal: %w", err)
	}
	return applied, nil
}

func migrationInstanceID(ctx context.Context, tx *sql.Tx, switchName string) (int64, error) {
	var id int64
	err := tx.QueryRowContext(ctx, `SELECT id FROM fs_instances WHERE instance_name = $1`, switchName).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		err = tx.QueryRowContext(ctx, insertFSInstanceSQL,
			switchName, cfg.CustomPbx.Web.Host, cfg.CustomPbx.Web.Port).Scan(&id)
	}
	return id, err
}

func migrationTableExists(ctx context.Context, tx *sql.Tx, table string) (bool, error) {
	var exists bool
	err := tx.QueryRowContext(ctx, `SELECT to_regclass($1) IS NOT NULL`, table).Scan(&exists)
	return exists, err
}
