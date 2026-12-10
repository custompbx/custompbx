package cdrDb

import (
	"context"
	"custompbx/daemonCache"
	"errors"

	"github.com/Masterminds/squirrel"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type cdrSource struct {
	config sourceConfig
	pool   *pgxpool.Pool
	table  string
	fields []string
}

var sourceGate = make(chan struct{}, 1)
var activeSource *cdrSource

// acquireSource leases a connection before a later request can retire the pool.
// The caller uses the same source and connection for the entire query.
func acquireSource(ctx context.Context) (*cdrSource, *pgxpool.Conn, error) {
	select {
	case sourceGate <- struct{}{}:
	case <-ctx.Done():
		return nil, nil, ctx.Err()
	}
	var failedPool *pgxpool.Pool
	defer func() {
		if failedPool == nil {
			<-sourceGate
			return
		}
		// Pool cleanup can outlive the caller's deadline. Limit it to one failed candidate at a time.
		go func() {
			failedPool.Close()
			<-sourceGate
		}()
	}()
	if err := ctx.Err(); err != nil {
		return nil, nil, err
	}

	config, err := readSourceConfig(ctx)
	if err != nil {
		return sourceError(ctx, err)
	}
	previous := activeSource
	changed := previous == nil || !previous.config.matches(config)
	newPool := previous == nil || previous.config.connection != config.connection
	var pool *pgxpool.Pool
	if newPool {
		pool, err = pgxpool.New(ctx, config.connection)
		if err != nil {
			return sourceError(ctx, errors.New("invalid CDR connection settings"))
		}
		failedPool = pool
	} else {
		pool = previous.pool
	}

	conn, err := pool.Acquire(ctx)
	if err != nil {
		return sourceError(ctx, errors.New("could not connect to CDR source"))
	}
	if !changed {
		daemonCache.SetCDR(true, nil)
		return previous, conn, nil
	}

	next := &cdrSource{config: config, pool: pool}
	if err := next.validate(ctx, conn); err != nil {
		conn.Release()
		return sourceError(ctx, err)
	}
	if err := ctx.Err(); err != nil {
		conn.Release()
		return nil, nil, err
	}
	activeSource = next
	failedPool = nil
	daemonCache.SetCDR(true, nil)
	if previous != nil && newPool {
		go previous.pool.Close()
	}
	return next, conn, nil
}

func (s *cdrSource) validate(ctx context.Context, conn *pgxpool.Conn) error {
	var tableParts []string
	// PostgreSQL parses identifier syntax, including quoted names and schema-qualified tables.
	err := conn.QueryRow(ctx, `
		SELECT parse_ident($1), ARRAY(
			SELECT CASE WHEN cardinality(parts) = 1 THEN parts[1] END
			FROM unnest($2::text[]) WITH ORDINALITY AS col(name, ordinal)
			CROSS JOIN LATERAL parse_ident(col.name) AS ident(parts)
			ORDER BY col.ordinal
		)`, s.config.table, s.config.columns,
	).Scan(&tableParts, &s.fields)
	if err != nil {
		return errors.New("invalid CDR table or column name")
	}
	s.table = pgx.Identifier(tableParts).Sanitize()
	query, args, err := squirrel.Select(cdrColumnSQL(s.fields)...).From(s.table).Limit(0).ToSql()
	if err != nil {
		return errors.New("invalid CDR schema")
	}
	rows, err := conn.Query(ctx, query, args...)
	if err != nil {
		return errors.New("could not read the configured CDR table and columns")
	}
	rows.Close()
	if rows.Err() != nil {
		return errors.New("could not read the configured CDR table and columns")
	}
	return nil
}

func sourceError(ctx context.Context, err error) (*cdrSource, *pgxpool.Conn, error) {
	if ctxErr := ctx.Err(); ctxErr != nil {
		return nil, nil, ctxErr
	}
	daemonCache.SetCDR(false, err)
	return nil, nil, err
}
