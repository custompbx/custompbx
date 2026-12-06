//go:build integration

package db

import (
	"context"
	"custompbx/integrationtest"
	"custompbx/mainStruct"
	"database/sql"
	"strings"
	"testing"
	"time"
)

func migrationTestDB(t *testing.T) *sql.DB {
	t.Helper()
	schema := integrationtest.NewPostgresSchema(t)
	database, err := sql.Open("postgres", schema.DSN)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { database.Close() })
	return database
}

func migrationTestExec(t *testing.T, database *sql.DB, query string, args ...any) {
	t.Helper()
	if _, err := database.ExecContext(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}

func expectMigrations(t *testing.T, database *sql.DB, instance string, want int) {
	t.Helper()
	if applied, err := runMigrations(t.Context(), database, instance); err != nil || applied != want {
		t.Fatalf("run migrations for %s: applied %d, want %d, error %v", instance, applied, want, err)
	}
}

func TestMigrationsFreshAndConcurrent(t *testing.T) {
	database := migrationTestDB(t)
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	type result struct {
		applied int
		err     error
	}
	start := make(chan struct{})
	results := make(chan result, 2)
	for range 2 {
		go func() {
			<-start
			applied, err := runMigrations(ctx, database, "fresh")
			results <- result{applied, err}
		}()
	}
	close(start)
	var firstStarts, restarts int
	for range 2 {
		result := <-results
		if result.err != nil {
			t.Fatal(result.err)
		}
		switch result.applied {
		case len(schemaMigrations):
			firstStarts++
		case 0:
			restarts++
		default:
			t.Fatalf("partially applied migration plan: %d", result.applied)
		}
	}
	if firstStarts != 1 || restarts != 1 {
		t.Fatalf("first starts %d, restarts %d", firstStarts, restarts)
	}
	var journalRows int
	var firstWrite time.Time
	err := database.QueryRow(`SELECT count(*), min(applied_at) FROM schema_migrations`).Scan(&journalRows, &firstWrite)
	if err != nil || journalRows != len(schemaMigrations) {
		t.Fatalf("journal rows %d, error %v", journalRows, err)
	}

	expectMigrations(t, database, "second", 0)
	var versions int
	err = database.QueryRow(`SELECT count(*) FROM web_settings WHERE param_name = $1 AND param_value = $2`,
		mainStruct.CustomPBXVersion, mainStruct.Version).Scan(&versions)
	if err != nil || versions != 2 {
		t.Fatalf("application versions for %d instances, error %v", versions, err)
	}
	var recordedAt time.Time
	err = database.QueryRow(`SELECT min(applied_at) FROM schema_migrations`).Scan(&recordedAt)
	if err != nil || !recordedAt.Equal(firstWrite) {
		t.Fatalf("journal changed after restart: %v, %v", recordedAt, err)
	}
}

func TestMigrationsReconcileLegacySchemaWithCurrentAppVersion(t *testing.T) {
	database := migrationTestDB(t)
	migrationTestExec(t, database, `
		CREATE TABLE web_settings (param_name VARCHAR PRIMARY KEY, param_value VARCHAR NOT NULL);
		CREATE TABLE web_users (
			id bigserial PRIMARY KEY, login text, group_id int, sip_id bigint, webrtc_lib text, ws text,
			verto_ws text, stun text, key text, lang int, avatar text, avatar_format text, enabled boolean
		);
		CREATE TABLE web_users_tokens (
			id bigserial PRIMARY KEY, user_id bigint REFERENCES web_users(id), token varchar,
			created timestamp DEFAULT now(), purpose varchar DEFAULT 'gui', UNIQUE(user_id, token)
		);
		CREATE TABLE config_cdr_pg_csv_schema (
			column_name varchar CHECK (column_name <> '')
		);
		CREATE TABLE config_verto_profile_parameters (
			param_name varchar, parent_id bigint, param_value varchar,
			CONSTRAINT legacy_verto_unique UNIQUE (param_name, parent_id)
		);
		INSERT INTO web_settings VALUES ('theme', 'dark');
		INSERT INTO web_users VALUES (1,'admin',1,NULL,'sipjs','','','','existing-password-hash',1,'','',true);
		INSERT INTO web_users_tokens(user_id, token, purpose) VALUES (1,'legacy-ключ','api');
		INSERT INTO config_cdr_pg_csv_schema VALUES ('destination_number');
		INSERT INTO config_verto_profile_parameters VALUES ('bind-local',1,'first-binding');
	`)
	migrationTestExec(t, database, `INSERT INTO web_settings VALUES ($1, $2)`, mainStruct.CustomPBXVersion, mainStruct.Version)

	expectMigrations(t, database, "legacy", len(schemaMigrations))
	gotUser, err := getWebUserFromMigrationFixture(t, database)
	if err != nil || gotUser == nil || gotUser.Login != "admin" || gotUser.Locale != "ru" || gotUser.Key != "existing-password-hash" {
		t.Fatalf("migrated token did not authenticate the original administrator: %+v, %v", gotUser, err)
	}
	var token sql.NullString
	var hash string
	var expiry time.Time
	err = database.QueryRow(`SELECT token, token_hash, expires_at FROM web_users_tokens`).Scan(&token, &hash, &expiry)
	if err != nil || token.Valid || hash != HashToken("legacy-ключ") || time.Until(expiry) < 89*24*time.Hour {
		t.Fatalf("legacy token conversion failed, error %v", err)
	}
	var theme string
	err = database.QueryRow(`SELECT param_value FROM web_settings JOIN web_users USING (instance_id) WHERE param_name = 'theme'`).Scan(&theme)
	if err != nil || theme != "dark" {
		t.Fatalf("legacy setting was not assigned to administrator's instance: %q, %v", theme, err)
	}

	var quote string
	err = database.QueryRow(`SELECT quote FROM config_cdr_pg_csv_schema WHERE column_name = 'destination_number'`).Scan(&quote)
	if err != nil || quote != "" {
		t.Fatalf("legacy CDR row has quote %q, error %v", quote, err)
	}
	migrationTestExec(t, database, `UPDATE config_cdr_pg_csv_schema SET column_name = '', quote = 'true'`)
	migrationTestExec(t, database, `INSERT INTO config_verto_profile_parameters (param_name, parent_id, param_value, secure)
		VALUES ('bind-local', 1, 'second-binding', 'true')`)
	if _, err := database.Exec(`INSERT INTO config_verto_profile_parameters (param_name, parent_id)
		VALUES ('bind-local', 1)`); err == nil {
		t.Fatal("duplicate Verto binding of the same security mode accepted")
	}

	migrationTestExec(t, database, `UPDATE web_users SET locale = 'en'`)
	expectMigrations(t, database, "legacy", 0)
	var locale string
	err = database.QueryRow(`SELECT locale FROM web_users`).Scan(&locale)
	if err != nil || locale != "en" {
		t.Fatalf("the administrator's locale changed on restart: %q, %v", locale, err)
	}
}

func getWebUserFromMigrationFixture(t *testing.T, database *sql.DB) (*mainStruct.WebUser, error) {
	t.Helper()
	previous := db
	db = database
	defer func() { db = previous }()
	return GetWebUserByToken(t.Context(), "legacy-ключ")
}

func TestMigrationsRollBackAndRetry(t *testing.T) {
	database := migrationTestDB(t)
	migrationTestExec(t, database, `
		CREATE TABLE config_cdr_pg_csv_schema (column_name varchar);
		CREATE TABLE config_verto_profile_parameters (param_name varchar, parent_id bigint, secure varchar);
		INSERT INTO config_verto_profile_parameters VALUES ('bind-local', 1, NULL), ('bind-local', 1, '');
	`)
	applied, err := runMigrations(t.Context(), database, "repair")
	if err == nil || !strings.Contains(err.Error(), "schema migration 3") || applied != 0 {
		t.Fatalf("failed migration reported applied=%d, error=%v", applied, err)
	}
	var journalExists, settingsExist, quoteExists bool
	err = database.QueryRow(`SELECT to_regclass('schema_migrations') IS NOT NULL,
		to_regclass('web_settings') IS NOT NULL,
		EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'config_cdr_pg_csv_schema'::regclass AND attname = 'quote')`).
		Scan(&journalExists, &settingsExist, &quoteExists)
	if err != nil || journalExists || settingsExist || quoteExists {
		t.Fatalf("failed migration left partial state: journal %t, settings %t, quote %t, error %v",
			journalExists, settingsExist, quoteExists, err)
	}

	migrationTestExec(t, database, `UPDATE config_verto_profile_parameters SET secure = 'true' WHERE secure = ''`)
	expectMigrations(t, database, "repair", len(schemaMigrations))
	expectMigrations(t, database, "repair", 0)
}

func TestBaselineCompletesPreviouslyJournaledStartup(t *testing.T) {
	database := migrationTestDB(t)
	if _, err := runMigrationPlan(t.Context(), database, "existing", schemaMigrations[:6]); err != nil {
		t.Fatal(err)
	}
	migrationTestExec(t, database, `
		INSERT INTO configurations_list (parent_id, position, name, description)
		VALUES ((SELECT id FROM fs_instances WHERE instance_name = 'existing'), 1, 'keep.conf', 'existing data');
		DELETE FROM schema_migrations WHERE version = 6;
		DROP TABLE hep_packets;
	`)
	expectMigrations(t, database, "existing", len(schemaMigrations)-5)
	var hepExists bool
	var description string
	if err := database.QueryRow(`SELECT to_regclass('hep_packets') IS NOT NULL,
		(SELECT description FROM configurations_list WHERE name = 'keep.conf')`).Scan(&hepExists, &description); err != nil || !hepExists || description != "existing data" {
		t.Fatalf("baseline did not complete startup without changing existing data: hep=%t description=%q error=%v", hepExists, description, err)
	}
	expectMigrations(t, database, "existing", 0)
}

func TestBaselineFailureRollsBackSchemaAndJournal(t *testing.T) {
	database := migrationTestDB(t)
	migrationTestExec(t, database, `CREATE TABLE hep_packets (id bigint)`)
	applied, err := runMigrations(t.Context(), database, "baseline-retry")
	if err == nil || !strings.Contains(err.Error(), "schema migration 6") || !strings.Contains(err.Error(), "hep_timestamp") || applied != 0 {
		t.Fatalf("baseline failure applied=%d error=%v", applied, err)
	}
	var journal, directory, users bool
	if err := database.QueryRow(`SELECT to_regclass('schema_migrations') IS NOT NULL,
		to_regclass('directory_domains') IS NOT NULL, to_regclass('web_users') IS NOT NULL`).Scan(&journal, &directory, &users); err != nil || journal || directory || users {
		t.Fatalf("failed baseline left partial schema: journal=%t directory=%t users=%t error=%v", journal, directory, users, err)
	}
	migrationTestExec(t, database, `DROP TABLE hep_packets`)
	expectMigrations(t, database, "baseline-retry", len(schemaMigrations))
}

func TestMigrationsRejectUnsupportedHistory(t *testing.T) {
	for _, test := range []struct {
		name      string
		statement string
		wantError string
	}{
		{"newer", "INSERT INTO schema_migrations(version, name) VALUES (999, 'from newer CustomPBX')", "newer schema migration 999"},
		{"gap", "DELETE FROM schema_migrations WHERE version = 1", "unexpected schema migration 2"},
	} {
		t.Run(test.name, func(t *testing.T) {
			database := migrationTestDB(t)
			expectMigrations(t, database, "current", len(schemaMigrations))
			migrationTestExec(t, database, test.statement)
			applied, err := runMigrations(t.Context(), database, "different")
			if err == nil || !strings.Contains(err.Error(), test.wantError) || applied != 0 {
				t.Fatalf("incompatible journal reported applied=%d, error=%v", applied, err)
			}
			var added bool
			err = database.QueryRow(`SELECT EXISTS (SELECT 1 FROM fs_instances WHERE instance_name = 'different')`).Scan(&added)
			if err != nil || added {
				t.Fatalf("incompatible journal allowed creating new instance: %t, error %v", added, err)
			}
		})
	}
}

func TestMigrationsPreserveExistingOwnersAndRejectAmbiguousRows(t *testing.T) {
	database := migrationTestDB(t)
	migrationTestExec(t, database, createInstancesTableSQL)
	migrationTestExec(t, database, `
		INSERT INTO fs_instances (id, instance_name) VALUES (1, 'first'), (2, 'second');
		CREATE TABLE web_users (
			id serial PRIMARY KEY, login varchar UNIQUE, instance_id bigint, lang integer, locale varchar(16)
		);
		INSERT INTO web_users (instance_id, lang, locale) VALUES (1, 1, 'en'), (2, 0, 'de'), (0, 0, 'fr');
	`)
	applied, err := runMigrations(t.Context(), database, "second")
	if err == nil || !strings.Contains(err.Error(), "2 FreeSWITCH instances registered") || applied != 0 {
		t.Fatalf("ambiguous migration reported applied=%d, error=%v", applied, err)
	}
	migrationTestExec(t, database, `UPDATE web_users SET instance_id = 1 WHERE instance_id = 0`)
	expectMigrations(t, database, "second", len(schemaMigrations))

	var unchanged bool
	err = database.QueryRow(`SELECT count(*) = 3 FROM web_users
		WHERE (id = 1 AND instance_id = 1 AND locale = 'en')
		   OR (id = 2 AND instance_id = 2 AND locale = 'de')
		   OR (id = 3 AND instance_id = 1 AND locale = 'fr')`).Scan(&unchanged)
	if err != nil || !unchanged {
		t.Fatalf("existing owners or locales changed, error %v", err)
	}
}
