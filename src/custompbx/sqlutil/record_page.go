package sqlutil

import (
	"slices"
	"time"

	"github.com/Masterminds/squirrel"
)

const RecordCountColumn = "COUNT(*) OVER() AS total"

func RecordFilter(column, operator, value string, fields []string, timestampColumn string) squirrel.Sqlizer {
	if !slices.Contains(fields, column) || !identifierPattern.MatchString(column) {
		return nil
	}
	if column == timestampColumn {
		switch operator {
		case "=", ">", "<", ">=", "<=":
			if _, err := time.Parse(time.RFC3339Nano, value); err == nil {
				return squirrel.Expr(column+" "+operator+" ?::text::timestamptz", value)
			}
		}
	}
	switch operator {
	case "=":
		return squirrel.Eq{column: value}
	case ">":
		return squirrel.Gt{column: value}
	case "<":
		return squirrel.Lt{column: value}
	case ">=", "=>":
		return squirrel.GtOrEq{column: value}
	case "<=", "=<":
		return squirrel.LtOrEq{column: value}
	case "!=":
		return squirrel.NotEq{column: value}
	case "LIKE":
		return squirrel.Like{column: value}
	case "NOT LIKE":
		return squirrel.NotLike{column: value}
	default:
		return nil
	}
}

func RecordOrder(fields []string, desc bool, allowed, defaults, ties []string) []string {
	order := make([]string, 0, len(fields)+len(defaults)+len(ties))
	for _, field := range fields {
		if slices.Contains(allowed, field) && identifierPattern.MatchString(field) && !slices.Contains(order, field) {
			order = append(order, field)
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
