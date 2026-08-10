package web

import (
	"custompbx/fsesl"
	"custompbx/mainStruct"
	"custompbx/pbxcache"
	"custompbx/webStruct"
	"log"
)

func sendGlobalVariableCommand(command string) {
	_, err := fsesl.SendBgapiCmd(command)
	if err != nil {
		log.Printf("component=freeswitch operation=set_global_variable result=failed")
		return
	}
	log.Printf("component=freeswitch operation=set_global_variable result=sent")
}

func GetGlobalVariables(data *webStruct.MessageData) webStruct.UserResponse {
	items := pbxcache.GetGlobalVariableList()

	return webStruct.UserResponse{GlobalVariables: &items, MessageType: data.Event}
}

func UpdateGlobalVariable(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Variable.Id == 0 || data.Variable.Name == "" || data.Variable.Value == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	if mainStruct.IsDynamicGlobalVar(data.Variable.Name) {
		return invalidRequestResponse(data.Event, "dynamic variable name")
	}

	variable := pbxcache.GetGlobalVariableById(data.Variable.Id)
	if variable == nil {
		return notFoundResponse(data.Event, "variable not found")
	}

	if variable.Type == "set" {
		if variable.Name != data.Variable.Name {
			sendGlobalVariableCommand("global_setvar " + variable.Name + "=")
		}
		sendGlobalVariableCommand("global_setvar " + data.Variable.Name + "=" + data.Variable.Value)
	}

	res, err := pbxcache.UpdateGlobalVariable(variable, data.Variable.Name, data.Variable.Value, data.Variable.Type)
	if err != nil || res == 0 {
		return operationFailedResponse(data.Event, "can't update")
	}
	item := map[int64]*mainStruct.GlobalVariable{variable.Id: variable}
	SaveGlobalVarsToFile(false)
	return webStruct.UserResponse{MessageType: data.Event, GlobalVariables: &item}
}

func SwitchGlobalVariable(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Variable.Id == 0 {
		return invalidRequestResponse(data.Event, "empty data")
	}

	if mainStruct.IsDynamicGlobalVar(data.Variable.Name) {
		return invalidRequestResponse(data.Event, "dynamic variable name")
	}

	variable := pbxcache.GetGlobalVariableById(data.Variable.Id)
	if variable == nil {
		return notFoundResponse(data.Event, "variable not found")
	}

	res, err := pbxcache.SwitchGlobalVariable(variable, data.Variable.Enabled)
	if err != nil || res == 0 {
		return operationFailedResponse(data.Event, "can't change")
	}
	if variable.Type == "set" {
		if data.Variable.Enabled {
			sendGlobalVariableCommand("global_setvar " + variable.Name + "=" + variable.Value)
		} else {
			sendGlobalVariableCommand("global_setvar " + variable.Name + "=")
		}
	}

	item := map[int64]*mainStruct.GlobalVariable{variable.Id: variable}
	SaveGlobalVarsToFile(false)
	return webStruct.UserResponse{MessageType: data.Event, GlobalVariables: &item}
}

func AddGlobalVariable(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Variable.Id != 0 || data.Variable.Name == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}
	if data.Variable.Type == "" {
		data.Variable.Type = "set"
	}

	if mainStruct.IsDynamicGlobalVar(data.Variable.Name) {
		return invalidRequestResponse(data.Event, "dynamic variable name")
	}

	variable := pbxcache.GetGlobalVariableByName(data.Variable.Name)
	if variable != nil {
		return codedErrorResponse(data.Event, errorCodeConflict, "variable name already exists", false)
	}

	variable, err := pbxcache.SetGlobalVariable(data.Variable.Name, data.Variable.Value, data.Variable.Type, false)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if variable.Type == "set" {
		sendGlobalVariableCommand("global_setvar " + data.Variable.Name + "=" + data.Variable.Value)
	}
	item := map[int64]*mainStruct.GlobalVariable{variable.Id: variable}
	SaveGlobalVarsToFile(false)
	return webStruct.UserResponse{MessageType: data.Event, GlobalVariables: &item}
}

func DelGlobalVariable(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Variable.Id == 0 {
		return invalidRequestResponse(data.Event, "empty data")
	}

	if mainStruct.IsDynamicGlobalVar(data.Variable.Name) {
		return invalidRequestResponse(data.Event, "dynamic variable name")
	}

	variable := pbxcache.GetGlobalVariableById(data.Variable.Id)
	if variable == nil {
		return notFoundResponse(data.Event, "variable not found")
	}

	res := pbxcache.DelGlobalVariable(variable)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't delete")
	}
	SaveGlobalVarsToFile(false)
	if variable.Type == "set" {
		sendGlobalVariableCommand("global_setvar " + variable.Name + "=")
	}
	return webStruct.UserResponse{MessageType: data.Event, Id: &res}
}

func ImportGlobalVariables(data *webStruct.MessageData) webStruct.UserResponse {
	fsesl.ImportGlobalVariables()
	SaveGlobalVarsToFile(false)
	return GetGlobalVariables(data)
}

func MoveGlobalVariable(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.CurrentIndex == 0 || data.PreviousIndex == 0 {
		return invalidRequestResponse(data.Event, "wrong position")
	}

	variable := pbxcache.GetGlobalVariableById(data.Id)
	if variable == nil || variable.Position != data.PreviousIndex {
		return notFoundResponse(data.Event, "variable not found")
	}

	err := pbxcache.MoveGlobalVariable(variable, data.CurrentIndex)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	items := pbxcache.GetGlobalVariableList()
	SaveGlobalVarsToFile(false)
	return webStruct.UserResponse{GlobalVariables: &items, MessageType: data.Event}
}

func SaveGlobalVarsToFile(withOs bool) {
	body, path, fileName := pbxcache.GlobalVariablesDropToFile()
	fsesl.SaveToFile(body, path, fileName, withOs)
}
