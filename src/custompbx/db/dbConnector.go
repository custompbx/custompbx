package db

import (
	"context"
	"custompbx/cfg"
	"custompbx/daemonCache"
	"custompbx/mainStruct"
	"database/sql"
	"fmt"
	"log"
	"strconv"
	"time"
)

var db *sql.DB

func DBConnect() {
	var err error
	dbinfo := fmt.Sprintf("user=%s password=%s dbname=%s host=%s port=%s fallback_application_name=%s sslmode=disable",
		cfg.CustomPbx.Db.User, cfg.CustomPbx.Db.Pass, cfg.CustomPbx.Db.Name, cfg.CustomPbx.Db.Host, strconv.Itoa(cfg.CustomPbx.Db.Port), cfg.AppName)
	db, err = sql.Open("postgres", dbinfo)
	if err != nil || db == nil {
		daemonCache.SetDatabase(false, err)
		return
	}
	if err = db.Ping(); err != nil {
		daemonCache.SetDatabase(false, err)
		return
	}
	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(25)
	db.SetConnMaxLifetime(5 * time.Minute)

	daemonCache.SetDatabase(true, nil)
}

func StartDB() {
	DBConnect()
	failures := 0
	for {
		if daemonCache.DatabaseConnected() {
			return
		}
		delay := databaseRetryDelay(failures)
		log.Printf("Failed to connect to the database. Retrying in %s...", delay)
		time.Sleep(delay)
		failures++
		DBConnect()
	}
}

const databaseRetryMaximum = 30 * time.Second

func databaseRetryDelay(failures int) time.Duration {
	if failures < 0 {
		failures = 0
	}
	delay := time.Second
	for i := 0; i < failures && delay < databaseRetryMaximum; i++ {
		delay *= 2
		if delay >= databaseRetryMaximum {
			return databaseRetryMaximum
		}
	}
	return delay
}

// Monitor keeps the exported dependency state synchronized with database/sql's
// automatic reconnect behavior. Notifications are emitted only for actual
// transitions, avoiding periodic WebSocket noise.
func Monitor(ctx context.Context, interval time.Duration, notify func(*mainStruct.DaemonState)) {
	monitorDatabase(ctx, interval, Ping, notify)
}

func monitorDatabase(ctx context.Context, interval time.Duration, check func(context.Context) error, notify func(*mainStruct.DaemonState)) {
	if interval <= 0 {
		interval = 5 * time.Second
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	last := daemonCache.DatabaseConnected()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			pingCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
			err := check(pingCtx)
			cancel()
			connected := err == nil
			daemonCache.SetDatabase(connected, err)
			if connected != last {
				last = connected
				if notify != nil {
					notify(daemonCache.Snapshot())
				}
			}
		}
	}
}

func panicErr(err error) {
	if err != nil {
		panic(err)
	}
}

func InitRootDB() {
	_, err := db.Exec(createInstancesTableSQL)
	panicErr(err)
}

const createInstancesTableSQL = `
	CREATE TABLE IF NOT EXISTS fs_instances(
		id serial NOT NULL PRIMARY KEY,
		instance_name VARCHAR UNIQUE,
		host VARCHAR,
		port INTEGER,
		auth VARCHAR,
		token VARCHAR,
		description VARCHAR,
		enabled BOOLEAN NOT NULL DEFAULT TRUE 
	);
`

func GetFsInstances(fsInstances *mainStruct.FsInstances) {
	instances, err := db.Query(`SELECT id, instance_name, host, port, auth, token, description, enabled FROM fs_instances;`)
	if err != nil {
		log.Printf("%+v", err)
		return
	}
	defer instances.Close()
	for instances.Next() {
		var instance mainStruct.FsInstance
		err := instances.Scan(&instance.Id, &instance.Name, &instance.Host, &instance.Port, &instance.Auth, &instance.Token, &instance.Description, &instance.Enabled)
		if err != nil {
			log.Printf("%+v", err)
			return
		}
		fsInstances.Set(&instance)
	}
}

const insertFSInstanceSQL = `
	INSERT INTO fs_instances(instance_name, host, port, auth, token, description)
	VALUES($1, $2, $3, 'blank', 'token', 'new instance') RETURNING id
`

func SetFSInstance(switchName string) (int64, error) {
	var instanceId int64
	err := db.QueryRow(insertFSInstanceSQL,
		switchName,
		cfg.CustomPbx.Web.Host,
		cfg.CustomPbx.Web.Port,
	).Scan(&instanceId)
	if err != nil {
		return instanceId, err
	}
	return instanceId, nil
}

func UpdateFSInstanceDescription(id int64, description string) error {
	_, err := db.Exec("UPDATE fs_instances SET description = $1 WHERE id = $2",
		description,
		id,
	)
	if err != nil {
		return err
	}
	return nil
}

func GetDB() *sql.DB {
	return db
}

// Ping verifies the live database connection without exposing the configured
// connection string to callers or logs.
func Ping(ctx context.Context) error {
	if db == nil {
		return fmt.Errorf("database is not initialized")
	}
	return db.PingContext(ctx)
}
