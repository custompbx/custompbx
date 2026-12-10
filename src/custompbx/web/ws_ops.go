package web

import (
	"custompbx/cache"
	"custompbx/db"
	"custompbx/fsesl"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"database/sql"
	"errors"
	"slices"
	"strings"
	"unicode/utf8"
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
	logs, total, err := db.GetList(data.OperationContext(), limit, offset, data.DBRequest.Filters, data.DBRequest.Order, cache.GetCurrentInstanceId())
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{Logs: &logs, Total: &total, MessageType: data.Event}
}

func getHEP(data *webStruct.MessageData) webStruct.UserResponse {
	limit, offset := normalizePagination(data.DBRequest.Limit, data.DBRequest.Offset)
	heps, total, err := db.GetHEPList(data.OperationContext(), limit, offset, data.DBRequest.Filters, data.DBRequest.Order, cache.GetCurrentInstanceId())
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{HEPs: &heps, Total: &total, MessageType: data.Event}
}

func GetHEPDetails(data *webStruct.MessageData) webStruct.UserResponse {
	if len(data.ArrVal) == 0 {
		return invalidRequestResponse(data.Event, "empty data")
	}
	heps, err := db.GetHEPDetailsList(data.OperationContext(), data.ArrVal, cache.GetCurrentInstanceId())
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{HEPsDetails: &heps, MessageType: data.Event}
}

func GetInstances(data *webStruct.MessageData) webStruct.UserResponse {
	cache.UpdateCacheInstances()
	var res = cache.GetFSInstances().GetList()
	var currentId = cache.GetCurrentInstanceId()
	editable := map[int64]bool{currentId: true}
	if len(instanceReadPeers.targets) > 0 {
		instances, err := db.ListAvailableInstances(data.OperationContext(), data.Context.User.Id)
		if err != nil {
			return dependencyErrorResponse(data.Event, err)
		}
		for _, instance := range instances {
			if instanceReadPeers.hasTarget(instance.ID) && instance.GroupID == mainStruct.GetAdminId() && !instance.ReadOnly {
				editable[instance.ID] = true
			}
		}
	}
	for id, item := range res {
		copy := *item
		copy.EditableAppearance = editable[id]
		res[id] = &copy
	}
	var peerIDs []int64
	for id := range instanceReadPeers.targets {
		if instance := res[id]; instance != nil && instance.Enabled {
			peerIDs = append(peerIDs, id)
		}
	}
	slices.Sort(peerIDs)
	return webStruct.UserResponse{FSInstances: &res, MessageType: "GetInstances", Id: &currentId, PeerInstanceIDs: peerIDs}
}

func (r *handlerRegistry) getAvailableInstances(data *webStruct.MessageData) webStruct.UserResponse {
	instances, err := db.ListAvailableInstances(data.OperationContext(), data.Context.User.Id)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	type catalogEntry struct {
		db.AvailableInstance
		Inspectable bool `json:"inspectable"`
	}
	localID := cache.GetCurrentInstanceId()
	catalog := make([]catalogEntry, 0, len(instances))
	for _, instance := range instances {
		catalog = append(catalog, catalogEntry{
			AvailableInstance: instance,
			Inspectable:       instance.ID == localID || instanceReadPeers.hasTarget(instance.ID),
		})
	}
	response := dataResponse(data.Event, catalog)
	response.Id = &localID
	if len(instanceReadPeers.targets) > 0 {
		response.WorkspaceEvents = r.workspaceOperations()
	}
	return response
}

func getInstanceReaders(data *webStruct.MessageData) webStruct.UserResponse {
	if !instanceReadPeers.hasTarget(data.Id) {
		return notFoundResponse(data.Event, "peer instance not configured")
	}
	readers, err := db.ListInstanceReaders(data.OperationContext(), cache.GetCurrentInstanceId(), data.Id)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	phoneUsers, err := db.ListInstancePhoneUsers(data.OperationContext(), data.Id)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	response := dataResponse(data.Event, readers)
	response.InstancePhoneUsers = phoneUsers
	return response
}

func setInstancePhone(data *webStruct.MessageData) webStruct.UserResponse {
	if !instanceReadPeers.hasTarget(data.Id) || data.IdInt <= 0 || data.ParamId < 0 {
		return invalidRequestResponse(data.Event, "peer instance and user are required")
	}
	err := db.SetInstancePhone(data.OperationContext(), cache.GetCurrentInstanceId(), data.Id, data.IdInt, data.ParamId)
	if errors.Is(err, sql.ErrNoRows) {
		return notFoundResponse(data.Event, "managed user or peer phone not found")
	}
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	return getInstanceReaders(data)
}

func setInstanceReadAccess(data *webStruct.MessageData) webStruct.UserResponse {
	if !instanceReadPeers.hasTarget(data.Id) {
		return notFoundResponse(data.Event, "peer instance not configured")
	}
	role := data.Value
	if role == "" && data.Enabled != nil {
		role = "none"
		if *data.Enabled {
			role = "read"
		}
	}
	if data.IdInt <= 0 || (role != "none" && role != "read" && role != "manage") {
		return invalidRequestResponse(data.Event, "user and access choice are required")
	}
	err := db.SetInstanceAccess(data.OperationContext(), cache.GetCurrentInstanceId(), data.Id, data.IdInt, role)
	if errors.Is(err, sql.ErrNoRows) {
		return notFoundResponse(data.Event, "eligible user or peer instance not found")
	}
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	b.Unicast(successResponse("[Instance] Catalog changed"), []*mainStruct.WebUser{{Id: data.IdInt}})
	return getInstanceReaders(data)
}

func UpdateInstanceDescription(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id <= 0 {
		return invalidRequestResponse(data.Event, "no id")
	}

	if data.Id != cache.GetCurrentInstanceId() && (data.DisplayName != nil || data.Accent != nil || len(instanceReadPeers.targets) > 0) {
		access, err := db.InstanceAccess(data.OperationContext(), data.Context.User.Id, data.Id)
		if err != nil {
			return dependencyErrorResponse(data.Event, err)
		}
		if !instanceReadPeers.hasTarget(data.Id) || access.ID == 0 || access.ReadOnly || access.GroupID != mainStruct.GetAdminId() {
			return codedErrorResponse(data.Event, errorCodePermissionDenied, "instance appearance requires a management grant", false)
		}
	}
	if data.DisplayName != nil {
		displayName := strings.TrimSpace(*data.DisplayName)
		if utf8.RuneCountInString(displayName) > 80 {
			return invalidRequestResponse(data.Event, "instance name cannot exceed 80 characters")
		}
		data.DisplayName = &displayName
	}
	if data.Accent != nil {
		switch *data.Accent {
		case "", "blue", "teal", "plum":
		default:
			return invalidRequestResponse(data.Event, "invalid instance accent")
		}
	}

	instance, err := db.UpdateInstanceMetadata(data.OperationContext(), data.Id, data.Value, data.DisplayName, data.Accent)
	if errors.Is(err, sql.ErrNoRows) {
		return notFoundResponse(data.Event, "instance not found")
	}
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	cache.GetFSInstances().Set(instance)
	itemValue := *instance
	itemValue.EditableAppearance = data.Id == cache.GetCurrentInstanceId() || instanceReadPeers.hasTarget(data.Id)
	b.Unicast(successResponse("[Instance] Catalog changed"), []*mainStruct.WebUser{{Id: data.Context.User.Id}})
	item := map[int64]*mainStruct.FsInstance{instance.Id: &itemValue}

	return webStruct.UserResponse{MessageType: data.Event, FSInstances: &item}

}
