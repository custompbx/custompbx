package sqlutil

import (
	"slices"
	"time"

	"github.com/Masterminds/squirrel"
	"github.com/lib/pq"
)

const RecordCountColumn = "COUNT(*) OVER() AS total"

func RecordFilter(column, operator, value string, fields []string, timestampColumn string) squirrel.Sqlizer {
	if !slices.Contains(fields, column) || !identifierPattern.MatchString(column) {
		return nil
	}
	identifier := pq.QuoteIdentifier(column)
	if column == timestampColumn {
		switch operator {
		case "=", ">", "<", ">=", "<=":
			if _, err := time.Parse(time.RFC3339Nano, value); err == nil {
				return squirrel.Expr(identifier+" "+operator+" ?::text::timestamptz", value)
			}
		}
	}
	switch operator {
	case "=":
		return squirrel.Eq{identifier: value}
	case ">":
		return squirrel.Gt{identifier: value}
	case "<":
		return squirrel.Lt{identifier: value}
	case ">=", "=>":
		return squirrel.GtOrEq{identifier: value}
	case "<=", "=<":
		return squirrel.LtOrEq{identifier: value}
	case "!=":
		return squirrel.NotEq{identifier: value}
	case "LIKE":
		return squirrel.Like{identifier: value}
	case "NOT LIKE":
		return squirrel.NotLike{identifier: value}
	default:
		return nil
	}
}

func RecordOrder(fields []string, desc bool, allowed, defaults, ties []string) []string {
	order := make([]string, 0, len(fields)+len(defaults)+len(ties))
	for _, field := range fields {
		if !slices.Contains(allowed, field) || !identifierPattern.MatchString(field) {
			continue
		}
		identifier := pq.QuoteIdentifier(field)
		if !slices.Contains(order, identifier) {
			order = append(order, identifier)
		}
	}
	if len(order) == 0 {
		return append(append(order, defaults...), ties...)
	}
	if desc {
		order[len(order)-1] += " DESC"
	}
	return append(order, ties...)
}
