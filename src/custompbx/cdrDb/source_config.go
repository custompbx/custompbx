package cdrDb

import (
	"context"
	"custompbx/cache"
	"custompbx/db"
	"custompbx/fsesl"
	"custompbx/mainStruct"
	"custompbx/webcache"
	"database/sql"
	"errors"
	"slices"
	"strings"
)

type sourceConfig struct {
	module       string
	connection   string
	table        string
	columns      []string
	recordColumn string
	recordPath   string
}

func (c sourceConfig) matches(other sourceConfig) bool {
	return c.module == other.module && c.connection == other.connection && c.table == other.table &&
		c.recordColumn == other.recordColumn && c.recordPath == other.recordPath && slices.Equal(c.columns, other.columns)
}

func readSourceConfig(ctx context.Context) (sourceConfig, error) {
	var config sourceConfig
	// Read the source, connection parameters and columns from one database snapshot.
	tx, err := db.DataDB().BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		return config, err
	}
	defer tx.Rollback()
	instanceID := cache.GetCurrentInstanceId()
	var selectedModule string
	err = tx.QueryRowContext(ctx, `
		SELECT COALESCE(max(param_value) FILTER (WHERE param_name = $2), ''),
		       COALESCE(max(param_value) FILTER (WHERE param_name = $3), ''),
		       COALESCE(max(param_value) FILTER (WHERE param_name = $4), ''),
		       COALESCE(max(param_value) FILTER (WHERE param_name = $5), '')
		FROM web_settings
		WHERE instance_id = $1 AND param_name IN ($2, $3, $4, $5)`,
		instanceID, webcache.CdrModule, webcache.CdrTable, webcache.CdrFileServeColumn, webcache.CdrFileServerPath,
	).Scan(&selectedModule, &config.table, &config.recordColumn, &config.recordPath)
	if err != nil {
		return config, err
	}

	var moduleID int64
	err = tx.QueryRowContext(ctx, `
		SELECT id, name FROM configurations_list
		WHERE parent_id = $1 AND ((name = $2 AND $4 <> 'odbc_cdr') OR name = $3)
		ORDER BY (name = $2) DESC LIMIT 1`,
		instanceID, mainStruct.ConfCdrPgCsv, mainStruct.ConfOdbcCdr, selectedModule,
	).Scan(&moduleID, &config.module)
	if errors.Is(err, sql.ErrNoRows) {
		return config, errors.New("no CDR module configuration")
	}
	if err != nil {
		return config, err
	}

	if config.module == mainStruct.ConfCdrPgCsv {
		err = config.loadPgCSV(ctx, tx, moduleID)
	} else {
		err = config.loadODBC(ctx, tx, moduleID)
	}
	if err != nil {
		return config, err
	}
	if err := tx.Commit(); err != nil {
		return config, err
	}

	config.connection = fsesl.ParseGlobalVars(config.connection)
	config.connection = strings.Replace(config.connection, "hostaddr=", "host=", 1)
	config.connection = strings.TrimPrefix(config.connection, "pgsql://")
	if config.connection == "" {
		return config, errors.New("no connection settings for CDR source")
	}
	if config.module == mainStruct.ConfCdrPgCsv {
		config.table = fsesl.ParseGlobalVars(config.table)
	}
	if config.table == "" {
		config.table = "cdr"
	}
	if len(config.columns) == 0 {
		return config, errors.New("no columns configured for CDR table")
	}
	return config, nil
}

func (c *sourceConfig) loadPgCSV(ctx context.Context, tx *sql.Tx, moduleID int64) error {
	err := tx.QueryRowContext(ctx, `
		SELECT COALESCE(max(param_value) FILTER (WHERE param_name = 'db-info'), ''),
		       COALESCE(max(param_value) FILTER (WHERE param_name = 'db-table'), '')
		FROM config_cdr_pg_csv_setting
		WHERE parent_id = $1 AND enabled AND param_name IN ('db-info', 'db-table')`, moduleID,
	).Scan(&c.connection, &c.table)
	if err != nil {
		return err
	}
	c.columns, err = readColumns(ctx, tx, `
		SELECT COALESCE(NULLIF(column_name, ''), var, '')
		FROM config_cdr_pg_csv_schema WHERE parent_id = $1 AND enabled ORDER BY position, id`, moduleID,
	)
	return err
}

func (c *sourceConfig) loadODBC(ctx context.Context, tx *sql.Tx, moduleID int64) error {
	if c.table == "" {
		c.table = "cdr"
	}
	err := tx.QueryRowContext(ctx, `
		SELECT COALESCE(max(param_value), '') FROM config_odbc_cdr_settings
		WHERE parent_id = $1 AND enabled AND param_name = 'odbc-dsn'`, moduleID,
	).Scan(&c.connection)
	if err != nil {
		return err
	}
	c.columns, err = readColumns(ctx, tx, `
		SELECT COALESCE(NULLIF(f.name, ''), f.chan_var_name, '')
		FROM config_odbc_cdr_tables_fields f
		JOIN config_odbc_cdr_tables t ON f.parent_id = t.id
		WHERE t.parent_id = $1 AND t.name = $2 AND t.enabled AND f.enabled
		ORDER BY f.position, f.id`, moduleID, c.table,
	)
	return err
}

func readColumns(ctx context.Context, tx *sql.Tx, query string, args ...any) ([]string, error) {
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var fields []string
	for rows.Next() {
		var field string
		if err := rows.Scan(&field); err != nil {
			return nil, err
		}
		if field != "" {
			fields = append(fields, field)
		}
	}
	return fields, rows.Err()
}
