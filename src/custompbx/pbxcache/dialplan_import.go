package pbxcache

import (
	"custompbx/cache"
	"custompbx/db"
	"custompbx/xmlStruct"
	"errors"
	"sync"
)

var dialplanImportMu sync.Mutex

func ImportDialplanXML(contextID int64, input xmlStruct.DialplanImport) error {
	dialplanImportMu.Lock()
	defer dialplanImportMu.Unlock()
	if dialplan == nil {
		return errors.New("dialplan unavailable")
	}
	instanceID := cache.GetCurrentInstanceId()
	if instanceID == 0 {
		return errors.New("no FreeSWITCH instance configured")
	}
	imported, err := db.ImportDialplanXML(instanceID, contextID, input)
	if err != nil {
		return err
	}
	for _, result := range imported {
		context := GetContext(result.Id)
		if context == nil {
			context = result
			context.Dialplan = dialplan
		}
		for _, extension := range result.Extensions.Props() {
			extension.Context = context
			for _, condition := range extension.Conditions.Props() {
				for _, regex := range condition.Regexes.Props() {
					dialplan.Regexes.Set(regex)
				}
				for _, action := range condition.Actions.Props() {
					dialplan.Actions.Set(action)
				}
				for _, action := range condition.AntiActions.Props() {
					dialplan.AntiActions.Set(action)
				}
				dialplan.Conditions.Set(condition)
			}
			dialplan.Extensions.Set(extension)
			context.Extensions.Set(extension)
		}
		context.CacheFullXML()
		if context == result {
			dialplan.Contexts.Set(context)
		}
	}
	return nil
}
