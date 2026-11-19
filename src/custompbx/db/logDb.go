package db

import (
	"custompbx/mainStruct"
	"custompbx/sqlutil"
	"database/sql"
	"errors"
	"fmt"
	"github.com/Masterminds/squirrel"
	"log"
	"strconv"
	"time"
)

const ConstTotal = "total"

func InitLogDB() {
	createLogTable(db)
	createLogTableIndex(db)
	go dbCron()
}

func createLogTable(db *sql.DB) {
	_, err := db.Exec(`
	CREATE TABLE IF NOT EXISTS freeswitch_logs(
		created TIMESTAMP DEFAULT now(),
		log_file VARCHAR,
		log_func VARCHAR,
		log_line INTEGER,
		log_level INTEGER,
		text_channel INTEGER,
		user_data VARCHAR,
		body VARCHAR,
		instance_id bigint NOT NULL REFERENCES fs_instances (id) ON DELETE CASCADE
	)
	WITH (OIDS=FALSE);`,
	)
	panicErr(err)
}

func createLogTableIndex(db *sql.DB) {
	_, err := db.Exec(`
	CREATE INDEX IF NOT EXISTS x_log_created ON freeswitch_logs(
		created
	);`,
	)
	panicErr(err)
}

func SetLogLine(logLine mainStruct.LogType) error {
	_, err := db.Exec(
		`INSERT INTO freeswitch_logs(log_file, log_func, log_line, log_level, text_channel, user_data, body) VALUES($1, $2, $3, $4, $5, $6, $7);`,
		logLine.LogFile, logLine.LogFunc, logLine.LogLine, logLine.LogLevel, logLine.TextChannel, logLine.UserData, logLine.Body)
	if err != nil {
		log.Printf("%+v", err.Error())
		return err
	}
	return nil
}

func SetLogLines(logLines []mainStruct.LogType, instanceId int64) error {
	if len(logLines) == 0 {
		return nil
	}
	query := "INSERT INTO freeswitch_logs(log_file, log_func, log_line, log_level, text_channel, user_data, body, instance_id) VALUES"
	var values []interface{}
	for i, logLine := range logLines {
		values = append(values, logLine.LogFile, logLine.LogFunc, logLine.LogLine, logLine.LogLevel, logLine.TextChannel, logLine.UserData, logLine.Body, instanceId)

		numFields := 8
		n := i * numFields

		query += `(`
		for j := 0; j < numFields; j++ {
			query += `$` + strconv.Itoa(n+j+1) + `,`
		}
		query = query[:len(query)-1] + `),`
	}
	query = query[:len(query)-1]
	_, err := db.Exec(query, values...)
	if err != nil {
		log.Printf("%+v", err.Error())
		return err
	}
	return nil
}

func GetLogs() ([]mainStruct.LogType, error) {
	logs, err := db.Query(
		`SELECT
					created,
					log_file,
					log_func,
					log_line,
					log_level,
					text_channel,
					user_data,
					body
				FROM freeswitch_logs
				ORDER BY created DESC
				LIMIT 1000
					`,
	)

	defer logs.Close()
	if err != nil {
		log.Printf("%+v", err.Error())
		return nil, err
	}
	var logLines []mainStruct.LogType
	for logs.Next() {
		logLine := mainStruct.LogType{}
		err := logs.Scan(&logLine.Created, &logLine.LogFile, &logLine.LogFunc, &logLine.LogLine, &logLine.LogLevel, &logLine.TextChannel, &logLine.UserData, &logLine.Body)
		if err != nil {
			log.Println(err.Error())
			continue
		}
		logLines = append(logLines, logLine)
	}
	return logLines, nil
}

func clearOldLogs() {
	_, err := db.Exec(
		`DELETE from freeswitch_logs
               WHERE created < now() - INTERVAL '1 day'`)
	if err != nil {
		log.Printf("clearOldLogs ERROR: %+v", err.Error())
	}
}

func dbCron() {
	everyHourTick := time.Tick(1 * time.Hour)

	for {
		select {
		case <-everyHourTick:
			clearOldLogs()
			// at hepDb.go
			clearOldHEPs()
		}
	}
}

func GetList(limit, offset int, filters []mainStruct.Filter, order mainStruct.Order, instanceID int64) ([]map[string]*interface{}, int, error) {
	fields := []string{"created", "log_file", "log_func", "log_line", "log_level", "text_channel", "user_data", "body"}
	base := squirrel.Select().From("freeswitch_logs").Where(squirrel.Eq{"instance_id": instanceID})
	return getRecordPage(base, fields, limit, offset, filters, order)
}

func GetHEPList(limit, offset int, filters []mainStruct.Filter, order mainStruct.Order, instanceID int64) ([]map[string]*interface{}, int, error) {
	fields := []string{
		"hep_timestamp", "sip_first_method", "sip_call_id", "hep_dst_ip", "hep_dst_port",
		"hep_src_ip", "hep_src_port", "sip_from_host", "sip_from_user", "sip_uri_user",
		"sip_uri_host", "sip_user_agent", "hep_node_id",
	}
	base := squirrel.Select().From("hep_packets").Where(squirrel.Eq{"instance_id": instanceID}).
		Where("sip_first_method IN ('INVITE', 'ACK', 'BYE', 'CANCEL', 'REGISTER', 'OPTIONS', 'PRACK', 'SUBSCRIBE', 'NOTIFY', 'PUBLISH', 'INFO', 'REFER', 'MESSAGE', 'UPDATE')")
	return getRecordPage(base, fields, limit, offset, filters, order)
}

func getRecordPage(base squirrel.SelectBuilder, fields []string, limit, offset int, filters []mainStruct.Filter, order mainStruct.Order) ([]map[string]*interface{}, int, error) {
	base = base.PlaceholderFormat(squirrel.Dollar).RunWith(db)
	timestamp := fields[0]
	for _, filter := range filters {
		if predicate := sqlutil.RecordFilter(filter.Field, filter.Operand, filter.FieldValue, fields, timestamp); predicate != nil {
			base = base.Where(predicate)
		}
	}

	formattedTime := fmt.Sprintf("to_char(%s, 'YYYY-MM-DD HH24:MI:SS.MS')", timestamp)
	// These capture tables are append-only and have no primary key. Use the row location
	// as the final tie-breaker for identical timestamps and other sort values.
	sorting := sqlutil.RecordOrder(order.Fields, order.Desc, fields, []string{timestamp + " DESC NULLS LAST"}, []string{"tableoid DESC", "ctid DESC"})
	rows, err := base.Column(formattedTime).Columns(fields[1:]...).Column(timestamp + "::timestamptz").Column(sqlutil.RecordCountColumn).
		OrderBy(sorting...).Limit(uint64(limit)).Offset(uint64(offset)).Query()
	if err != nil {
		return nil, 0, recordPageError(err)
	}
	defer rows.Close()

	results := make([]map[string]*interface{}, 0)
	total := 0
	for rows.Next() {
		values := make([]interface{}, 0, len(fields)+2)
		result := make(map[string]*interface{}, len(fields)+2)
		for _, field := range fields {
			var value interface{}
			values = append(values, &value)
			result[field] = &value
		}
		var recordTimestamp sql.NullTime
		if err := rows.Scan(append(values, &recordTimestamp, &total)...); err != nil {
			return nil, 0, recordPageError(err)
		}
		if recordTimestamp.Valid {
			var instant interface{} = recordTimestamp.Time.UTC().Format(time.RFC3339Nano)
			result["record_timestamp"] = &instant
		}
		var legacyTotal interface{} = int64(total)
		result[ConstTotal] = &legacyTotal
		results = append(results, result)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, recordPageError(err)
	}
	if len(results) == 0 && offset > 0 {
		rows.Close()
		if err := base.Column("COUNT(*)").QueryRow().Scan(&total); err != nil {
			return nil, 0, recordPageError(err)
		}
	}
	return results, total, nil
}

func recordPageError(err error) error {
	log.Println(err)
	return errors.New("error on select")
}
