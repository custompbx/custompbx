package web

import (
	"custompbx/cache"
	"custompbx/db"
	"custompbx/fsesl"
	"custompbx/mainStruct"
	"custompbx/pbxcache"
	"custompbx/webStruct"
	"strings"
)

func getFSCLICommands(data *webStruct.MessageData) webStruct.UserResponse {
	commands, err := fsesl.GetAPICommands()
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	return dataResponse(data.Event, commands)
}

func runCLICommand(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Name == "" {
		return invalidRequestResponse(data.Event, "empty command")
	}
	res := fsesl.OneTimeConnectCommand(strings.TrimSpace(data.Name))

	return webStruct.UserResponse{MessageType: data.Event, Response: &res}
}

func RealFSCLIConnect(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Name == "" {
		return invalidRequestResponse(data.Event, "empty command")
	}
	res := fsesl.OneTimeConnectCommand(strings.TrimSpace(data.Name))

	return webStruct.UserResponse{MessageType: data.Event, Response: &res}
}

func RealFSCLICommand(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Name == "" {
		return invalidRequestResponse(data.Event, "empty command")
	}
	res := fsesl.OneTimeConnectCommand(strings.TrimSpace(data.Name))

	return webStruct.UserResponse{MessageType: data.Event, Response: &res}
}

func GetLogs(data *webStruct.MessageData) webStruct.UserResponse {
	limit, offset := normalizePagination(data.DBRequest.Limit, data.DBRequest.Offset)
	logs, total, err := db.GetList(limit, offset, data.DBRequest.Filters, data.DBRequest.Order, cache.GetCurrentInstanceId())
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{Logs: &logs, Total: &total, MessageType: data.Event}
}

func getHEP(data *webStruct.MessageData) webStruct.UserResponse {
	limit, offset := normalizePagination(data.DBRequest.Limit, data.DBRequest.Offset)
	heps, total, err := db.GetHEPList(limit, offset, data.DBRequest.Filters, data.DBRequest.Order, cache.GetCurrentInstanceId())
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{HEPs: &heps, Total: &total, MessageType: data.Event}
}

func GetHEPDetails(data *webStruct.MessageData) webStruct.UserResponse {
	if len(data.ArrVal) == 0 {
		return invalidRequestResponse(data.Event, "empty data")
	}
	heps, err := db.GetHEPDetailsList(data.ArrVal, cache.GetCurrentInstanceId())
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{HEPsDetails: &heps, MessageType: data.Event}
}

func GetInstances(data *webStruct.MessageData) webStruct.UserResponse {
	cache.UpdateCacheInstances()
	var res = cache.GetFSInstances().GetList()
	var currentId = cache.GetCurrentInstanceId()
	return webStruct.UserResponse{FSInstances: &res, MessageType: "GetInstances", Id: &currentId}
}

func UpdateInstanceDescription(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "no id")
	}

	instance := cache.GetFSInstances().GetById(data.Id)
	if instance == nil {
		return notFoundResponse(data.Event, "instance not found")
	}

	err := pbxcache.UpdateFSInstanceDescription(instance, data.Value)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	item := map[int64]*mainStruct.FsInstance{instance.Id: instance}

	return webStruct.UserResponse{MessageType: data.Event, FSInstances: &item}

}
