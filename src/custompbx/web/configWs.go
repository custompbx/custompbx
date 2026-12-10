package web

import (
	"custompbx/altData"
	"custompbx/altStruct"
	"custompbx/cache"
	"custompbx/fsesl"
	"custompbx/intermediateDB"
	"custompbx/mainStruct"
	"custompbx/pbxcache"
	"custompbx/webStruct"
	"fmt"
	"github.com/custompbx/customorm"
	"log"
)

func getConfParent(name string) *altStruct.ConfigurationsList {
	conf, err := altData.GetModuleByName(mainStruct.GetModuleNameByConfName(name))
	if err != nil {
		return nil
	}
	return conf
}

func getConfig(data *webStruct.MessageData, item interface{}) webStruct.UserResponse {
	ctx := data.OperationContext()
	var parent interface{}
	filter := map[string]customorm.FilterFields{"Parent": {Flag: true}}
	if data.Id == 0 {
		confName := altData.GetConfNameByStruct(item)
		conf, err := altData.GetModuleByNameContext(ctx, mainStruct.GetModuleNameByConfName(confName))
		if err != nil {
			if ctx.Err() != nil {
				return dependencyErrorResponse(data.Event, ctx.Err())
			}
			exists := false
			return webStruct.UserResponse{Exists: &exists, MessageType: data.Event}
		}
		parent = conf
	} else {
		parent = nil
		filter["Parent"] = customorm.FilterFields{Flag: true, UseValue: true, Value: data.Id}
	}

	module := altData.GetConfInstanceByStruct(item, parent)
	if module == nil {
		return invalidRequestResponse(data.Event, "unknown config")
	}
	var res interface{}
	var err error
	if hasPagedRequest(data.DBRequest) {
		filterStr := buildFilteredConfigRequest(filter, data.DBRequest)
		res, err = intermediateDB.GetByFilteredValuesContext(ctx,
			module,
			filterStr,
		)
		if err != nil {
			return dependencyErrorResponse(data.Event, err)
		}
		//TODO: with total all the time
		filterStr.Count = true
		resCount, err := intermediateDB.GetByFilteredValuesContext(ctx,
			module,
			filterStr,
		)
		if err != nil {
			return dependencyErrorResponse(data.Event, err)
		}
		if len(resCount) == 0 {
			return operationFailedResponse(data.Event, "can't count total")
		}
		total, ok := resCount[0].(int64)
		if !ok {
			return operationFailedResponse(data.Event, "can't get total")
		}
		res = paginatedResult{Items: res, Total: total}
	} else {
		res, err = intermediateDB.GetByValuesAsMapContext(ctx,
			module,
			filter,
		)
	}

	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return dataResponse(data.Event, res)
}

func getConferenceLayoutConfig() *altStruct.ConfigurationsList {
	parent, _ := altData.GetCurrentConfigByName(mainStruct.ConfConferenceLayouts)
	return parent
}

func getConferenceLayoutsConfig(data *webStruct.MessageData, item interface{}) webStruct.UserResponse {
	if data.Name != "layout" && data.Name != "group" {
		return invalidRequestResponse(data.Event, "wrong usage")
	}
	var parent interface{}
	filter := map[string]customorm.FilterFields{"Parent": {Flag: true}}
	ctx := data.OperationContext()
	parent, err := altData.GetCurrentConfigByNameContext(ctx, mainStruct.ConfConferenceLayouts)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if parent == (*altStruct.ConfigurationsList)(nil) {
		exists := false
		return webStruct.UserResponse{Exists: &exists, MessageType: data.Event}
	}

	module := altData.GetConfInstanceByStruct(item, parent)
	if module == nil {
		return invalidRequestResponse(data.Event, "unknown config")
	}
	var res interface{}

	res, err = intermediateDB.GetByValuesAsMapContext(ctx,
		module,
		filter,
	)

	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{Data: res, MessageType: data.Event}
}

func getConfigInnerParent(data *webStruct.MessageData, item interface{}) webStruct.UserResponse {
	filter := map[string]customorm.FilterFields{"Parent": {Flag: true}}
	res, err := intermediateDB.GetByValuesAsMapContext(
		data.OperationContext(),
		item,
		filter,
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{Data: &res, MessageType: data.Event}
}

func delConfig(data *webStruct.MessageData, item interface{}) webStruct.UserResponse {
	res, err := intermediateDB.GetByIdFromDB(item)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	err = intermediateDB.DeleteById(item)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{Data: &res, MessageType: data.Event}
}

func setConfig(data *webStruct.MessageData, item interface{}) webStruct.UserResponse {
	ctx := data.OperationContext()
	id, err := intermediateDB.InsertItemContext(ctx, item)
	if err != nil {
		logConfigResult(data.Event, item, 0, "insert_failed")
		return dependencyErrorResponse(data.Event, err)
	}

	result, err := intermediateDB.GetByIdArgContext(ctx, item, id)
	if err != nil {
		logConfigResult(data.Event, item, id, "readback_failed")
		return dependencyErrorResponse(data.Event, err)
	}

	logConfigResult(data.Event, item, id, "saved")
	return webStruct.UserResponse{Data: &result, MessageType: data.Event}
}

func logConfigResult(event string, item any, id int64, result string) {
	log.Printf("component=configuration operation=%q object_type=%T object_id=%d result=%s", event, item, id, result)
}

func updateConfig(data *webStruct.MessageData, item interface{}) webStruct.UserResponse {
	items, ok := item.(struct {
		S interface{}
		A []string
	})
	if !ok {
		return invalidRequestResponse(data.Event, "no mandatory params")
	}
	result, err := intermediateDB.UpdateFuncContext(data.OperationContext(), items.S, items.A)
	if err != nil {
		return configUpdateErrorResponse(data.Event, "configuration item", err)
	}

	var returnList bool
	for _, v := range items.A {
		if v != "Position" {
			continue
		}
		returnList = true
		break
	}
	if returnList {
		return getConfigInnerParent(data, result)
	}

	return webStruct.UserResponse{Data: &result, MessageType: data.Event}
}

func GetConfModules(data *webStruct.MessageData) webStruct.UserResponse {
	res, err := intermediateDB.GetByValue(
		&altStruct.ConfigurationsList{Parent: &mainStruct.FsInstance{Id: cache.GetCurrentInstanceId()}},
		map[string]bool{"Parent": true},
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	result := pbxcache.GetConfigs(res)

	return webStruct.UserResponse{MessageType: data.Event, Modules: result}
}

func getAvailableModules(data *webStruct.MessageData) webStruct.UserResponse {
	modules, err := fsesl.GetAvailableModules()
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	return dataResponse(data.Event, modules)
}

func reloadConfModules(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "configuration not found")
	}
	res, err := intermediateDB.GetByValue(
		&altStruct.ConfigurationsList{Id: data.Id},
		map[string]bool{"Id": true},
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if len(res) == 0 {
		return notFoundResponse(data.Event, "configuration not found")
	}
	module, ok := res[0].(altStruct.ConfigurationsList)
	if !ok {
		return notFoundResponse(data.Event, "configuration not found")
	}

	comm := "reload " + mainStruct.GetModuleNameByConfName(module.Name)
	if mainStruct.GetModuleNameByConfName(module.Name) == mainStruct.ConfAcl {
		comm = "reloadacl"
	}
	_, err = fsesl.SendBgapiCmd(comm)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{MessageType: data.Event}
}

func unloadConfModules(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "configuration not found")
	}
	res, err := intermediateDB.GetByValue(
		&altStruct.ConfigurationsList{Id: data.Id},
		map[string]bool{"Id": true},
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if len(res) == 0 {
		return notFoundResponse(data.Event, "configuration not found")
	}
	module, ok := res[0].(altStruct.ConfigurationsList)

	if !ok {
		return notFoundResponse(data.Event, "configuration not found")
	}

	comm := "unload " + mainStruct.GetModuleNameByConfName(module.Name)
	if mainStruct.GetModuleNameByConfName(module.Name) == mainStruct.ConfAcl {
		comm = "reloadacl"
	}
	_, err = fsesl.SendBgapiCmd(comm)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{MessageType: data.Event}
}

func loadConfModules(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "configuration not found")
	}
	res, err := intermediateDB.GetByValue(
		&altStruct.ConfigurationsList{Id: data.Id},
		map[string]bool{"Id": true},
	)

	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if len(res) == 0 {
		return notFoundResponse(data.Event, "configuration not found")
	}
	module, ok := res[0].(altStruct.ConfigurationsList)

	if !ok {
		return notFoundResponse(data.Event, "configuration not found")
	}

	comm := "load " + mainStruct.GetModuleNameByConfName(module.Name)
	if mainStruct.GetModuleNameByConfName(module.Name) == mainStruct.ConfAcl {
		comm = "reloadacl"
	}
	_, err = fsesl.SendBgapiCmd(comm)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	return webStruct.UserResponse{MessageType: data.Event}
}

func switchConfModules(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 || data.Enabled == nil {
		return invalidRequestResponse(data.Event, "configuration not found")
	}

	err := intermediateDB.UpdateByIdByValuesMap(
		&altStruct.ConfigurationsList{Id: data.Id, Enabled: *data.Enabled},
		map[string]bool{"Enabled": true},
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	res, err := intermediateDB.GetByValue(
		&altStruct.ConfigurationsList{Parent: &mainStruct.FsInstance{Id: cache.GetCurrentInstanceId()}},
		map[string]bool{"Parent": true},
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	result := pbxcache.GetConfigs(res)

	return webStruct.UserResponse{MessageType: data.Event, Modules: result}
}

func importConfModules(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Name == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	confName := data.Name + ".conf"
	if !mainStruct.IsConfName(confName) {
		return invalidRequestResponse(data.Event, "unknown config")
	}
	err := fsesl.GetXMLModuleConfiguration(confName)
	if err != nil {
		return addNamedItemErrorResponse(data.Event, err)
	}

	if confName == mainStruct.ConfConference {
		_ = fsesl.GetXMLModuleConfiguration(mainStruct.ConfConferenceLayouts)
	}

	return GetConfModules(data)
}

func TruncateModuleConfig(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "configuration not found")
	}

	// if conference delete conference layouts too
	conf, _ := intermediateDB.GetByIdArg(&altStruct.ConfigurationsList{}, data.Id)
	if conf != nil {
		r, ok := conf.(altStruct.ConfigurationsList)
		if ok {
			if r.Name == mainStruct.ConfConference {
				conf, _ := intermediateDB.GetByStructValue(&altStruct.ConfigurationsList{Name: mainStruct.ConfConferenceLayouts}, []string{"Name"})
				if conf != nil && len(conf) > 0 {
					c, ok := conf[0].(altStruct.ConfigurationsList)
					if ok && c.Id != 0 {
						intermediateDB.DeleteById(&altStruct.ConfigurationsList{Id: c.Id})
					}
				}
			}
		}
	}

	err := intermediateDB.DeleteById(&altStruct.ConfigurationsList{Id: data.Id})
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	res, err := intermediateDB.GetByValue(
		&altStruct.ConfigurationsList{Parent: &mainStruct.FsInstance{Id: cache.GetCurrentInstanceId()}},
		map[string]bool{"Parent": true},
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	result := pbxcache.GetConfigs(res)
	return webStruct.UserResponse{MessageType: data.Event, Modules: result}
}

func ImportXMLModuleConfig(data *webStruct.MessageData) webStruct.UserResponse {
	if data.File == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	total, err := fsesl.ParseConfigXML(data.File)
	if err == nil {
		return moduleImportReply(data, total, webStruct.UserResponse{})
	}
	return moduleImportReply(data, total, invalidRequestResponse(data.Event, err.Error()))
}

func importConfAllModules(data *webStruct.MessageData) webStruct.UserResponse {
	total, err := fsesl.GetXMLConfigurations()
	if err == nil {
		return moduleImportReply(data, total, webStruct.UserResponse{})
	}
	return moduleImportReply(data, total, dependencyErrorResponse(data.Event, err))
}

func fromScratchConfModules(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Name == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	confName := data.Name + ".conf"
	if !mainStruct.IsConfName(confName) {
		return invalidRequestResponse(data.Event, "unknown config")
	}
	if _, err := altData.CreateEmptyConfiguration(confName); err != nil {
		return addNamedItemErrorResponse(data.Event, err)
	}
	moduleName := mainStruct.GetModuleNameByConfName(confName)
	if moduleName != "" && confName != mainStruct.ConfPostLoadModules && confName != mainStruct.ConfPostLoadSwitch {
		fsesl.SetModuleLoadedStatus(moduleName)
	}
	return GetConfModules(data)
}

func moduleImportReply(data *webStruct.MessageData, total int, failure webStruct.UserResponse) webStruct.UserResponse {
	failure.Total = &total
	if total == 0 && failure.Error != "" {
		return failure
	}
	catalog := GetConfModules(data)
	if failure.Error != "" {
		failure.Modules = catalog.Modules
		return failure
	}
	catalog.Total = &total
	return catalog
}

func runProfileCommand(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	profileI, err := intermediateDB.GetByIdFromDB(&altStruct.ConfigSofiaProfile{Id: data.Id})
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if profileI == nil {
		return notFoundResponse(data.Event, "profile not found")
	}
	profile, ok := profileI.(altStruct.ConfigSofiaProfile)
	if !ok {
		return notFoundResponse(data.Event, "profile not found")
	}
	if data.Name == "" || !mainStruct.CheckCommand(data.Name) {
		return invalidRequestResponse(data.Event, "unknown command")
	}

	if (data.Name == mainStruct.CommandSofiaProfileKillgw || data.Name == mainStruct.CommandSofiaProfileStartgw) && data.IdInt == 0 {
		return invalidRequestResponse(data.Event, "empty data")
	}
	gatewayName := ""
	if data.Name == mainStruct.CommandSofiaProfileKillgw || data.Name == mainStruct.CommandSofiaProfileStartgw {
		gatewayI, err := intermediateDB.GetByIdFromDB(&altStruct.ConfigSofiaProfileGateway{Id: data.IdInt})
		if err != nil {
			return dependencyErrorResponse(data.Event, err)
		}
		if gatewayI == nil {
			return notFoundResponse(data.Event, "gateway not found")
		}
		gateway, ok := gatewayI.(altStruct.ConfigSofiaProfileGateway)
		if !ok {
			return notFoundResponse(data.Event, "gateway not found")
		}
		gatewayName = gateway.Name
	}

	command := fmt.Sprintf("sofia profile %s %s %s", profile.Name, data.Name, gatewayName)

	_, err = fsesl.SendBgapiCmd(command)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{MessageType: data.Event}
}

/*
	func ImportCallcenterAgentsAdnTiers(data *webStruct.MessageData) webStruct.UserResponse {
		fsesl.GetCallcenterAgents()
		fsesl.GetCallcenterTiers()
		//fsesl.GetCallcenterMembers()

		resp := GetCallcenterAgents(data, user)
		tiers := GetCallcenterTiers(data, user)
		resp.CallcenterTiers = tiers.CallcenterTiers
		resp.AltTotal = tiers.Total
		return resp
	}
*/
func ImportCallcenterAgentsAdnTiers(data *webStruct.MessageData) webStruct.UserResponse {
	fsesl.GetCallcenterAgents()
	fsesl.GetCallcenterTiers()
	return successResponse(data.Event)
}

func runCallcenterQueueCommand(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	queueI, err := intermediateDB.GetByIdFromDB(&altStruct.ConfigCallcenterQueue{Id: data.Id})
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	queue, ok := queueI.(altStruct.ConfigCallcenterQueue)
	if !ok {
		return notFoundResponse(data.Event, "queue not found")
	}
	if data.Name == "" || !mainStruct.CheckQueueCommand(data.Name) {
		return invalidRequestResponse(data.Event, "unknown command")
	}

	command := fmt.Sprintf("callcenter_config queue %s %s", data.Name, queue.Name)

	_, err = fsesl.SendBgapiCmd(command)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{MessageType: data.Event}
}
