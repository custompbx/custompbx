package cdrDb

import (
	"context"
	"custompbx/altData"
	"custompbx/altStruct"
	"custompbx/fsesl"
	"custompbx/intermediateDB"
	"custompbx/mainStruct"
	"custompbx/sqlutil"
	"custompbx/webcache"
	"errors"
	"github.com/Masterminds/squirrel"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"log"
	"net"
	"slices"
	"strings"
)

func GetList(limit, offset int, filters []mainStruct.Filter, order mainStruct.Order) ([]map[string]interface{}, int, error) {
	ctx := context.Background()
	pool := getCDRPool(ctx)
	if pool == nil {
		return nil, 0, errors.New("no db connection")
	}
	moduleName := webcache.GetWebSetting(webcache.CdrModule)
	var mod *altStruct.ConfigurationsList
	table := ""
	var fieldsArr []string
	if moduleName != "odbc_cdr" {
		mod, _ = altData.GetModuleByName(mainStruct.ModCdrPgCsv)
		setI, err := intermediateDB.GetByValue(
			&altStruct.ConfigCdrPgCsvSetting{Parent: mod, Enabled: true, Name: "db-table"},
			map[string]bool{"Parent": true, "Enabled": true, "Name": true},
		)
		if err == nil && len(setI) > 0 {
			set, ok := setI[0].(altStruct.ConfigCdrPgCsvSetting)
			if ok {
				table = fsesl.ParseGlobalVars(set.Value)
			}
		}
	}
	if mod == nil {
		mod, _ = altData.GetModuleByName(mainStruct.ModOdbcCdr)
		table = webcache.GetWebSetting(webcache.CdrTable)
	}

	if mod == nil {
		return nil, 0, errors.New("no config")
	}

	if table == "" {
		table = "cdr"
	}

	if mod.Module == mainStruct.ModCdrPgCsv {
		list, err := intermediateDB.GetByValue(
			&altStruct.ConfigCdrPgCsvSchema{Parent: mod, Enabled: true},
			map[string]bool{"Parent": true, "Enabled": true},
		)
		if err != nil {
			return nil, 0, errors.New("no schema")
		}
		for _, fieldI := range list {
			field, ok := fieldI.(altStruct.ConfigCdrPgCsvSchema)
			if !ok {
				continue
			}
			if field.Column != "" {
				fieldsArr = append(fieldsArr, field.Column)
			} else if field.Var != "" {
				fieldsArr = append(fieldsArr, field.Var)
			}
		}
	} else {
		odbcTableI, err := intermediateDB.GetByValue(
			&altStruct.ConfigOdbcCdrTable{Parent: mod, Enabled: true, Name: table},
			map[string]bool{"Parent": true, "Enabled": true, "Name": true},
		)
		if err != nil || len(odbcTableI) == 0 {
			return nil, 0, errors.New("table not found")
		}
		odbcTable, ok := odbcTableI[0].(altStruct.ConfigOdbcCdrTable)
		if !ok {
			return nil, 0, errors.New("table not found")
		}

		list, err := intermediateDB.GetByValue(
			&altStruct.ConfigOdbcCdrTableField{Parent: &odbcTable, Enabled: true},
			map[string]bool{"Parent": true, "Enabled": true},
		)
		if list == nil {
			return nil, 0, errors.New("no schema")
		}
		for _, fieldI := range list {
			field, ok := fieldI.(altStruct.ConfigOdbcCdrTableField)
			if !ok {
				continue
			}
			if field.Name != "" {
				fieldsArr = append(fieldsArr, field.Name)
			} else if field.ChanVarName != "" {
				fieldsArr = append(fieldsArr, field.ChanVarName)
			}
		}
	}

	if len(fieldsArr) == 0 {
		return nil, 0, errors.New("no columns to select")
	}
	rows, total, err := selectCDRPage(ctx, pool, table, fieldsArr, limit, offset, filters, order)
	if err != nil {
		return nil, 0, err
	}
	recordColumn := webcache.GetWebSetting(webcache.CdrFileServeColumn)
	recordPath := webcache.GetWebSetting(webcache.CdrFileServerPath)
	for _, row := range rows {
		if path, ok := row[recordColumn].(string); ok && strings.TrimSpace(path) != "" {
			row[recordColumn] = "./cdr/records/" + strings.TrimPrefix(path, recordPath)
		}
	}
	return rows, total, nil
}

func selectCDRPage(ctx context.Context, pool *pgxpool.Pool, table string, fieldsArr []string, limit, offset int, filters []mainStruct.Filter, order mainStruct.Order) ([]map[string]interface{}, int, error) {
	base := squirrel.Select().From(table).PlaceholderFormat(squirrel.Dollar)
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
		ties = append(ties, "ROW("+strings.Join(fieldsArr, ", ")+")::text COLLATE \"C\"")
	}
	sorting := sqlutil.RecordOrder(order.Fields, order.Desc, fieldsArr, defaults, ties)
	query, args, err := base.Columns(fieldsArr...).Column(sqlutil.RecordCountColumn).
		OrderBy(sorting...).Limit(uint64(limit)).Offset(uint64(offset)).ToSql()
	if err != nil {
		return nil, 0, cdrSelectError(err)
	}
	cdrs, err := pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, cdrSelectError(err)
	}
	defer cdrs.Close()

	results := make([]map[string]interface{}, 0)
	total := 0
	fieldDescriptions := cdrs.FieldDescriptions()
	for cdrs.Next() {
		values, err := cdrs.Values()
		if err != nil {
			return nil, 0, cdrSelectError(err)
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
		return nil, 0, cdrSelectError(err)
	}
	if len(results) == 0 && offset > 0 {
		cdrs.Close()
		query, args, err := base.Column("COUNT(*)").ToSql()
		if err != nil {
			return nil, 0, cdrSelectError(err)
		}
		if err := pool.QueryRow(ctx, query, args...).Scan(&total); err != nil {
			return nil, 0, cdrSelectError(err)
		}
	}
	return results, total, nil
}

func cdrSelectError(err error) error {
	log.Println(err)
	return errors.New("error on select")
}
