package cdrDb

import (
	"context"
	"custompbx/altData"
	"custompbx/altStruct"
	"custompbx/daemonCache"
	"custompbx/fsesl"
	"custompbx/intermediateDB"
	"custompbx/mainStruct"
	"custompbx/webcache"
	"errors"
	"github.com/jackc/pgx/v5/pgxpool"
	"log"
	"strings"
	"sync"
)

var poolMu sync.Mutex
var cdrPool *pgxpool.Pool

func getCDRPool(ctx context.Context) *pgxpool.Pool {
	poolMu.Lock()
	defer poolMu.Unlock()
	if cdrPool != nil {
		return cdrPool
	}
	dbInfo := ""
	moduleName := webcache.GetWebSetting(webcache.CdrModule)

	var mod *altStruct.ConfigurationsList
	if moduleName != "odbc_cdr" {
		moduleName = "cdr_pg_csv"
		mod, _ = altData.GetModuleByName(mainStruct.ModCdrPgCsv)
		setI, err := intermediateDB.GetByValue(
			&altStruct.ConfigCdrPgCsvSetting{Parent: mod, Enabled: true, Name: "db-info"},
			map[string]bool{"Parent": true, "Enabled": true, "Name": true},
		)
		if err == nil && len(setI) > 0 {
			set, ok := setI[0].(altStruct.ConfigCdrPgCsvSetting)
			if ok {
				dbInfo = fsesl.ParseGlobalVars(set.Value)
			}
		}
	}
	if mod == nil {
		moduleName = "odbc_cdr"
		mod, _ = altData.GetModuleByName(mainStruct.ModOdbcCdr)
		setI, err := intermediateDB.GetByValue(
			&altStruct.ConfigOdbcCdrSetting{Parent: mod, Enabled: true, Name: "odbc-dsn"},
			map[string]bool{"Parent": true, "Enabled": true, "Name": true},
		)
		if err == nil && len(setI) > 0 {
			set, ok := setI[0].(altStruct.ConfigOdbcCdrSetting)
			if ok {
				dbInfo = fsesl.ParseGlobalVars(set.Value)
			}
		}
	}

	if dbInfo == "" {
		daemonCache.SetCDR(false, errors.New("no config for cdr module "+moduleName))
		return nil
	}
	dbInfo = strings.Replace(dbInfo, "hostaddr=", "host=", 1)
	dbInfo = strings.Replace(dbInfo, "pgsql://", "", 1)

	pool, err := pgxpool.New(ctx, dbInfo)
	if err == nil {
		err = pool.Ping(ctx)
	}
	if err != nil {
		if pool != nil {
			pool.Close()
		}
		daemonCache.SetCDR(false, err)
		log.Println(err)
		return nil
	}
	cdrPool = pool
	daemonCache.SetCDR(true, nil)
	return pool
}
