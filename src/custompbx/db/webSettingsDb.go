package db

import (
	"context"
	"custompbx/mainStruct"
	"log"
	"maps"
	"slices"

	"github.com/lib/pq"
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

func SaveWebSettings(ctx context.Context, settings map[string]string, instanceID int64) error {
	if len(settings) == 0 {
		return nil
	}
	keys := slices.Sorted(maps.Keys(settings))
	values := make([]string, len(keys))
	for i, key := range keys {
		values[i] = settings[key]
	}
	_, err := db.ExecContext(ctx, `
		INSERT INTO web_settings(param_name, param_value, instance_id)
		SELECT param_name, param_value, $1 FROM unnest($2::text[], $3::text[]) AS setting(param_name, param_value)
		ON CONFLICT(param_name, instance_id) DO UPDATE SET param_value = EXCLUDED.param_value
		WHERE web_settings.param_value IS DISTINCT FROM EXCLUDED.param_value`, instanceID, pq.Array(keys), pq.Array(values),
	)
	return err
}
