package db

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/lib/pq"
)

const resourceRole = "custompbx_resource"
const resourceScope = "NULLIF(current_setting('custompbx.instance_id', true), '')::bigint"

// DataDB serves PBX resources. The original pool serves the instance catalog,
// sessions and schema migrations, which need to see more than one instance.
func DataDB() *sql.DB {
	if dataDB != nil {
		return dataDB
	}
	return db
}

var dataDB *sql.DB

type instanceConnector struct {
	driver.Connector
	instanceID int64
	restrict   bool
}

func (c instanceConnector) Connect(ctx context.Context) (driver.Conn, error) {
	conn, err := c.Connector.Connect(ctx)
	if err != nil {
		return nil, err
	}
	executor, ok := conn.(driver.ExecerContext)
	if !ok {
		_ = conn.Close()
		return nil, errors.New("PostgreSQL connection cannot initialize its instance scope")
	}
	_, err = executor.ExecContext(ctx, `SELECT set_config('custompbx.instance_id', $1, false)`, []driver.NamedValue{
		{Ordinal: 1, Value: strconv.FormatInt(c.instanceID, 10)},
	})
	if err == nil && c.restrict {
		_, err = executor.ExecContext(ctx, "SET ROLE "+resourceRole, nil)
	}
	if err != nil {
		_ = conn.Close()
		return nil, err
	}
	return conn, nil
}

func InitInstanceData(ctx context.Context, instanceID int64, restrict bool) error {
	if instanceID <= 0 {
		return errors.New("instance ID is required for the resource pool")
	}
	if restrict {
		if err := prepareResourceRole(ctx); err != nil {
			return err
		}
	}
	connector, err := pq.NewConnector(connectionString())
	if err != nil {
		return err
	}
	pool := sql.OpenDB(instanceConnector{Connector: connector, instanceID: instanceID, restrict: restrict})
	configurePool(pool)
	if err := pool.PingContext(ctx); err != nil {
		_ = pool.Close()
		return fmt.Errorf("start resource pool: %w", err)
	}
	dataDB = pool
	return nil
}

func prepareResourceRole(ctx context.Context) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(435092550)`); err != nil {
		return err
	}
	var exists, unsafe bool
	if err := tx.QueryRowContext(ctx, `SELECT count(*) > 0,
		COALESCE(bool_or(rolsuper OR rolbypassrls OR rolcanlogin OR rolcreaterole OR rolcreatedb), false)
		FROM pg_roles WHERE rolname = $1`, resourceRole).Scan(&exists, &unsafe); err != nil {
		return err
	}
	if unsafe {
		return errors.New("custompbx_resource must be a restricted NOLOGIN role")
	}
	if !exists {
		if _, err := tx.ExecContext(ctx, "CREATE ROLE "+resourceRole+" NOLOGIN NOINHERIT"); err != nil {
			return fmt.Errorf("create resource role: %w", err)
		}
	}
	var schema, login string
	if err := tx.QueryRowContext(ctx, `SELECT current_schema(), session_user`).Scan(&schema, &login); err != nil {
		return err
	}
	var ownsTables bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (
		SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = $1 AND c.relowner = (SELECT oid FROM pg_roles WHERE rolname = $2)
	)`, schema, resourceRole).Scan(&ownsTables); err != nil {
		return err
	}
	if ownsTables {
		return errors.New("custompbx_resource must not own application tables")
	}
	var missingPolicy string
	if err := tx.QueryRowContext(ctx, `
		SELECT COALESCE(string_agg(c.relname, ', ' ORDER BY c.relname), '')
		FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = $1 AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
			AND (c.relname ~ '^(config_|directory_|dialplan_|web_directory_users_)'
				OR c.relname IN ('fs_instances', 'configurations_list', 'agents', 'tiers', 'members', 'global_variables',
					'freeswitch_logs', 'hep_packets'))
	`, schema).Scan(&missingPolicy); err != nil {
		return err
	}
	if missingPolicy != "" {
		return fmt.Errorf("PBX tables are missing required instance ownership policies: %s", missingPolicy)
	}
	var membership bool
	if err := tx.QueryRowContext(ctx, `SELECT pg_has_role(session_user, $1, 'MEMBER')`, resourceRole).Scan(&membership); err != nil {
		return err
	}
	if !membership {
		if _, err := tx.ExecContext(ctx, "GRANT "+resourceRole+" TO "+pq.QuoteIdentifier(login)); err != nil {
			return fmt.Errorf("grant resource role: %w", err)
		}
	}
	qualified := pq.QuoteIdentifier(schema)
	for _, statement := range []string{
		"GRANT USAGE ON SCHEMA " + qualified + " TO " + resourceRole,
		"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA " + qualified + " TO " + resourceRole,
		"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA " + qualified + " TO " + resourceRole,
	} {
		if _, err := tx.ExecContext(ctx, statement); err != nil {
			return err
		}
	}
	return tx.Commit()
}

type ownershipReference struct {
	column string
	parent string
	key    string
}

func installResourcePolicies(ctx context.Context, tx *sql.Tx) error {
	var schema string
	if err := tx.QueryRowContext(ctx, `SELECT current_schema()`).Scan(&schema); err != nil {
		return err
	}
	rows, err := tx.QueryContext(ctx, `
		SELECT child.relname, field.attname, parent.relname, link.attname
		FROM pg_constraint fk
		JOIN pg_class child ON child.oid = fk.conrelid
		JOIN pg_class parent ON parent.oid = fk.confrelid
		JOIN pg_namespace ns ON ns.oid = child.relnamespace AND ns.oid = parent.relnamespace
		JOIN pg_attribute field ON field.attrelid = child.oid AND field.attnum = fk.conkey[1]
		JOIN pg_attribute link ON link.attrelid = parent.oid AND link.attnum = fk.confkey[1]
		WHERE fk.contype = 'f' AND cardinality(fk.conkey) = 1 AND ns.nspname = $1
		ORDER BY child.relname, field.attname
	`, schema)
	if err != nil {
		return err
	}
	refs := make(map[string][]ownershipReference)
	for rows.Next() {
		var table string
		var ref ownershipReference
		if err := rows.Scan(&table, &ref.column, &ref.parent, &ref.key); err != nil {
			rows.Close()
			return err
		}
		refs[table] = append(refs[table], ref)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	// Use a single ownership path per table. All additional references to
	// resources are constrained too, except web_users.sip_id, which can be unset.
	owned := map[string]bool{"fs_instances": true}
	for changed := true; changed; {
		changed = false
		for table, edges := range refs {
			if owned[table] {
				continue
			}
			for _, edge := range edges {
				if owned[edge.parent] {
					owned[table] = true
					changed = true
					break
				}
			}
		}
	}
	prefix := pq.QuoteIdentifier(schema) + "."
	for table := range owned {
		name := pq.QuoteIdentifier(table)
		var conditions []string
		if table == "fs_instances" {
			conditions = append(conditions, "id = "+resourceScope)
		}
		// web_users allows web accounts to be mapped to endpoints; the
		// account's instance_id is authoritative and avoids a policy cycle.
		for _, edge := range refs[table] {
			if !owned[edge.parent] || table == edge.parent || (table == "web_users" && edge.parent != "fs_instances") {
				continue
			}
			column := name + "." + pq.QuoteIdentifier(edge.column)
			if edge.parent == "fs_instances" {
				conditions = append(conditions, column+" = "+resourceScope)
				continue
			}
			conditions = append(conditions, "("+column+" IS NULL OR EXISTS (SELECT 1 FROM "+
				prefix+pq.QuoteIdentifier(edge.parent)+" AS owner WHERE owner."+pq.QuoteIdentifier(edge.key)+" = "+column+"))")
		}
		if len(conditions) == 0 {
			return fmt.Errorf("no ownership policy for %s", table)
		}
		condition := "current_user <> '" + resourceRole + "' OR (" + strings.Join(conditions, " AND ") + ")"
		if _, err := tx.ExecContext(ctx, "ALTER TABLE "+prefix+name+" ENABLE ROW LEVEL SECURITY; CREATE POLICY custompbx_instance_scope ON "+
			prefix+name+" USING ("+condition+") WITH CHECK ("+condition+")"); err != nil {
			return fmt.Errorf("install instance policy for %s: %w", table, err)
		}
	}
	return nil
}
