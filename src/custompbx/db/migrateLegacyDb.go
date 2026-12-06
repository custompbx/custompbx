package db

import (
	"context"
	"database/sql"
	"fmt"
	"strings"

	"github.com/lib/pq"
)

// These steps also reconcile databases created before the journal existed.
// Legacy tables may be absent on a fresh install. The baseline migration
// creates them in the same transaction with the reconciled definitions.
func migrateWebInstanceOwnership(ctx context.Context, tx *sql.Tx) error {
	if _, err := tx.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS web_settings (
			param_name VARCHAR NOT NULL,
			param_value VARCHAR NOT NULL DEFAULT '',
			instance_id BIGINT NOT NULL REFERENCES fs_instances(id) ON DELETE CASCADE,
			UNIQUE (param_name, instance_id)
		)
	`); err != nil {
		return err
	}

	for _, table := range []string{"web_settings", "web_users"} {
		exists, err := migrationTableExists(ctx, tx, table)
		if err != nil {
			return err
		}
		if exists {
			if err := scopeLegacyWebTable(ctx, tx, table); err != nil {
				return fmt.Errorf("%s: %w", table, err)
			}
		}
	}

	_, err := tx.ExecContext(ctx, `
		DO $$
		DECLARE legacy_constraint name;
		BEGIN
			FOR legacy_constraint IN
				SELECT c.conname FROM pg_constraint c
				JOIN pg_attribute a ON a.attrelid = c.conrelid AND c.conkey = ARRAY[a.attnum]
				WHERE c.conrelid = 'web_settings'::regclass
				  AND c.contype IN ('u', 'p') AND a.attname = 'param_name'
			LOOP
				EXECUTE format('ALTER TABLE web_settings DROP CONSTRAINT %I', legacy_constraint);
			END LOOP;
		END $$;
	`)
	if err != nil {
		return err
	}
	return ensureMigrationUniqueIndex(ctx, tx, "web_settings", "web_settings_param_instance_uq", []string{"param_name", "instance_id"})
}

func scopeLegacyWebTable(ctx context.Context, tx *sql.Tx, table string) error {
	// Table names come from migrateWebInstanceOwnership's fixed list.
	tableSQL := pq.QuoteIdentifier(table)
	_, err := tx.ExecContext(ctx, `ALTER TABLE `+tableSQL+` ADD COLUMN IF NOT EXISTS instance_id BIGINT`)
	if err != nil {
		return err
	}
	var unassigned bool
	err = tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM `+tableSQL+` WHERE instance_id IS NULL OR instance_id = 0)`).Scan(&unassigned)
	if err != nil {
		return err
	}
	if unassigned {
		var ownerID, instanceCount int64
		if err := tx.QueryRowContext(ctx, `SELECT min(id), count(*) FROM fs_instances`).Scan(&ownerID, &instanceCount); err != nil {
			return err
		}
		if instanceCount != 1 {
			return fmt.Errorf("cannot assign legacy rows automatically with %d FreeSWITCH instances registered", instanceCount)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE `+tableSQL+` SET instance_id = $1 WHERE instance_id IS NULL OR instance_id = 0`, ownerID); err != nil {
			return err
		}
	}

	if _, err := tx.ExecContext(ctx, `ALTER TABLE `+tableSQL+` ALTER COLUMN instance_id SET NOT NULL, ALTER COLUMN instance_id DROP DEFAULT`); err != nil {
		return err
	}
	var hasForeignKey bool
	err = tx.QueryRowContext(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM pg_constraint c
			JOIN pg_attribute src ON src.attrelid = c.conrelid AND c.conkey = ARRAY[src.attnum]
			JOIN pg_attribute dst ON dst.attrelid = c.confrelid AND c.confkey = ARRAY[dst.attnum]
			WHERE c.conrelid = to_regclass($1) AND c.confrelid = 'fs_instances'::regclass
			  AND c.contype = 'f' AND c.confdeltype = 'c' AND c.convalidated
			  AND src.attname = 'instance_id' AND dst.attname = 'id'
		)
	`, table).Scan(&hasForeignKey)
	if err != nil || hasForeignKey {
		return err
	}
	_, err = tx.ExecContext(ctx, `ALTER TABLE `+tableSQL+` ADD FOREIGN KEY (instance_id) REFERENCES fs_instances(id) ON DELETE CASCADE`)
	return err
}

func migrateCDRPgCsvSchema(ctx context.Context, tx *sql.Tx) error {
	exists, err := migrationTableExists(ctx, tx, "config_cdr_pg_csv_schema")
	if err != nil || !exists {
		return err
	}
	_, err = tx.ExecContext(ctx, `
		ALTER TABLE config_cdr_pg_csv_schema ADD COLUMN IF NOT EXISTS quote VARCHAR DEFAULT '';
		UPDATE config_cdr_pg_csv_schema SET quote = '' WHERE quote IS NULL;
		ALTER TABLE config_cdr_pg_csv_schema
			DROP CONSTRAINT IF EXISTS config_cdr_pg_csv_schema_column_name_check,
			ALTER COLUMN quote SET DEFAULT '',
			ALTER COLUMN quote SET NOT NULL;
	`)
	return err
}

func migrateVertoProfileParameters(ctx context.Context, tx *sql.Tx) error {
	const table = "config_verto_profile_parameters"
	exists, err := migrationTableExists(ctx, tx, table)
	if err != nil || !exists {
		return err
	}
	_, err = tx.ExecContext(ctx, `
		ALTER TABLE config_verto_profile_parameters ADD COLUMN IF NOT EXISTS secure VARCHAR;
		UPDATE config_verto_profile_parameters SET secure = '' WHERE secure IS NULL;
		ALTER TABLE config_verto_profile_parameters
			ALTER COLUMN secure SET DEFAULT '', ALTER COLUMN secure SET NOT NULL;
		DO $$
		DECLARE legacy_constraint name;
		BEGIN
			FOR legacy_constraint IN
				SELECT c.conname FROM pg_constraint c
				JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
				WHERE c.conrelid = 'config_verto_profile_parameters'::regclass AND c.contype = 'u'
				GROUP BY c.oid, c.conname
				HAVING array_agg(a.attname::text ORDER BY a.attname::text) = ARRAY['param_name', 'parent_id']
			LOOP
				EXECUTE format('ALTER TABLE config_verto_profile_parameters DROP CONSTRAINT %I', legacy_constraint);
			END LOOP;
		END $$;
	`)
	if err != nil {
		return err
	}
	return ensureMigrationUniqueIndex(ctx, tx, table, "config_verto_profile_parameters_param_parent_secure_uq", []string{"param_name", "parent_id", "secure"})
}

func ensureMigrationUniqueIndex(ctx context.Context, tx *sql.Tx, table, index string, columns []string) error {
	var exists bool
	err := tx.QueryRowContext(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM pg_index i
			WHERE i.indrelid = to_regclass($1)
			  AND i.indisunique AND i.indisvalid AND i.indimmediate
			  AND i.indpred IS NULL AND i.indexprs IS NULL
			  AND ARRAY(
				SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, position)
				JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
				WHERE k.position <= i.indnkeyatts ORDER BY a.attname::text
			  ) = ARRAY(SELECT unnest($2::text[]) ORDER BY 1)
		)
	`, table, pq.Array(columns)).Scan(&exists)
	if err != nil || exists {
		return err
	}

	indexColumns := make([]string, len(columns))
	for i, column := range columns {
		indexColumns[i] = pq.QuoteIdentifier(column)
	}
	_, err = tx.ExecContext(ctx, "CREATE UNIQUE INDEX "+pq.QuoteIdentifier(index)+" ON "+
		pq.QuoteIdentifier(table)+" ("+strings.Join(indexColumns, ", ")+")")
	return err
}

func migrateWebUserLocales(ctx context.Context, tx *sql.Tx) error {
	exists, err := migrationTableExists(ctx, tx, "web_users")
	if err != nil || !exists {
		return err
	}
	_, err = tx.ExecContext(ctx, `
		ALTER TABLE web_users ADD COLUMN IF NOT EXISTS locale VARCHAR(16);
		UPDATE web_users SET locale = CASE WHEN lang = 1 THEN 'ru' ELSE 'en' END
			WHERE locale IS NULL OR locale = '';
		UPDATE web_users SET locale = 'en'
			WHERE locale NOT IN ('en','fr','de','es','pt-BR','it','tr','ru','ar','fa','hi','zh-Hans','ja','ko');
		ALTER TABLE web_users ALTER COLUMN locale SET DEFAULT 'en', ALTER COLUMN locale SET NOT NULL;
	`)
	return err
}

func migrateWebUserTokens(ctx context.Context, tx *sql.Tx) error {
	exists, err := migrationTableExists(ctx, tx, "web_users_tokens")
	if err != nil || !exists {
		return err
	}
	_, err = tx.ExecContext(ctx, `
		ALTER TABLE web_users_tokens
			ADD COLUMN IF NOT EXISTS token_hash CHAR(64),
			ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP,
			ADD COLUMN IF NOT EXISTS last_used TIMESTAMP;
		UPDATE web_users_tokens
			SET token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex'),
				expires_at = COALESCE(expires_at, now() + CASE
					WHEN purpose = 'api' THEN interval '2160 hours' ELSE interval '24 hours' END),
				token = NULL
			WHERE token_hash IS NULL AND token IS NOT NULL;
		UPDATE web_users_tokens SET token = NULL WHERE token IS NOT NULL;
	`)
	if err != nil {
		return err
	}
	return ensureMigrationUniqueIndex(ctx, tx, "web_users_tokens", "web_users_tokens_hash_idx", []string{"token_hash"})
}
