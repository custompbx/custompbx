package cdrDb

import (
	"context"
	"custompbx/mainStruct"
	"custompbx/sqlutil"
	"errors"
	"github.com/Masterminds/squirrel"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"log"
	"net"
	"slices"
	"strings"
)

func GetList(ctx context.Context, limit, offset int, filters []mainStruct.Filter, order mainStruct.Order) ([]map[string]interface{}, int, error) {
	source, conn, err := acquireSource(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer conn.Release()

	rows, total, err := selectCDRPage(ctx, conn, source.table, source.fields, limit, offset, filters, order)
	if err != nil {
		return nil, 0, err
	}
	for _, row := range rows {
		if path, ok := row[source.config.recordColumn].(string); ok && strings.TrimSpace(path) != "" {
			row[source.config.recordColumn] = "./cdr/records/" + strings.TrimPrefix(path, source.config.recordPath)
		}
	}
	return rows, total, nil
}

func cdrColumnSQL(fields []string) []string {
	columns := make([]string, len(fields))
	for i, field := range fields {
		columns[i] = pgx.Identifier{field}.Sanitize()
	}
	return columns
}

func selectCDRPage(ctx context.Context, conn *pgxpool.Conn, table string, fieldsArr []string, limit, offset int, filters []mainStruct.Filter, order mainStruct.Order) ([]map[string]interface{}, int, error) {
	base := squirrel.Select().From(table).PlaceholderFormat(squirrel.Dollar)
	columns := cdrColumnSQL(fieldsArr)
	for _, filter := range filters {
		if predicate := sqlutil.RecordFilter(filter.Field, filter.Operand, filter.FieldValue, fieldsArr, "start_stamp"); predicate != nil {
			base = base.Where(predicate)
		}
	}

	var defaults, ties []string
	if slices.Contains(fieldsArr, "start_stamp") {
		defaults = append(defaults, "start_stamp DESC NULLS LAST")
	}
	for _, field := range []string{"id", "uuid"} {
		if slices.Contains(fieldsArr, field) {
			ties = append(ties, field+" DESC NULLS LAST")
		}
	}
	if len(ties) == 0 {
		// Configured CDR sources can omit both identifiers or point to a view.
		ties = append(ties, "ROW("+strings.Join(columns, ", ")+")::text COLLATE \"C\"")
	}
	sorting := sqlutil.RecordOrder(order.Fields, order.Desc, fieldsArr, defaults, ties)
	query, args, err := base.Columns(columns...).Column(sqlutil.RecordCountColumn).
		OrderBy(sorting...).Limit(uint64(limit)).Offset(uint64(offset)).ToSql()
	if err != nil {
		return nil, 0, cdrSelectError(ctx, err)
	}
	cdrs, err := conn.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, cdrSelectError(ctx, err)
	}
	defer cdrs.Close()

	results := make([]map[string]interface{}, 0)
	total := 0
	fieldDescriptions := cdrs.FieldDescriptions()
	for cdrs.Next() {
		values, err := cdrs.Values()
		if err != nil {
			return nil, 0, cdrSelectError(ctx, err)
		}
		total = int(values[len(fieldsArr)].(int64))
		result := make(map[string]interface{}, len(fieldDescriptions))
		for i, desc := range fieldDescriptions {
			switch desc.DataTypeOID {
			case pgtype.UUIDOID:
				value, ok := values[i].([16]byte)
				if !ok {
					result[desc.Name] = nil
					continue
				}
				result[desc.Name] = uuid.UUID(value).String()
			case pgtype.InetOID:
				value, ok := values[i].(*net.IPNet)
				if !ok {
					result[desc.Name] = nil
					continue
				}
				result[desc.Name] = value.String()
			default:
				result[desc.Name] = values[i]
			}
		}
		results = append(results, result)
	}
	if err := cdrs.Err(); err != nil {
		return nil, 0, cdrSelectError(ctx, err)
	}
	if len(results) == 0 && offset > 0 {
		cdrs.Close()
		query, args, err := base.Column("COUNT(*)").ToSql()
		if err != nil {
			return nil, 0, cdrSelectError(ctx, err)
		}
		if err := conn.QueryRow(ctx, query, args...).Scan(&total); err != nil {
			return nil, 0, cdrSelectError(ctx, err)
		}
	}
	return results, total, nil
}

func cdrSelectError(ctx context.Context, err error) error {
	if ctxErr := ctx.Err(); ctxErr != nil {
		return ctxErr
	}
	log.Println(err)
	return errors.New("error on select")
}
