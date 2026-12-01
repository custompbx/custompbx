package db

import (
	"custompbx/mainStruct"
	"log"
)

func GetWebSettings(settings *mainStruct.WebSettings, instanceId int64) {
	params, err := db.Query(
		`SELECT param_name, param_value FROM web_settings WHERE instance_id = $1`, instanceId,
	)
	if err != nil {
		log.Printf("%+v", err)
		return
	}
	defer params.Close()
	for params.Next() {
		var name string
		var value string
		err := params.Scan(&name, &value)
		if err != nil {
			log.Printf("%+v", err)
			return
		}
		settings.Set(name, value)
	}
}

func AddWebSetting(name, value string, instanceId int64) error {
	_, err := db.Exec(
		`INSERT INTO web_settings(param_name, param_value, instance_id) VALUES($1, $2, $3) ON CONFLICT(param_name, instance_id) DO UPDATE SET param_value = $2`, name, value, instanceId)

	return err
}
