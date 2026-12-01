package web

import (
	"custompbx/altData"
	"custompbx/altStruct"
	"custompbx/cache"
	"custompbx/db"
	"custompbx/fsesl"
	"custompbx/intermediateDB"
	"custompbx/webStruct"
	"github.com/custompbx/customorm"
	"regexp"
	"strconv"
	"strings"
)

func getDirectoryVariableNames(data *webStruct.MessageData) webStruct.UserResponse {
	names, err := db.GetDirectoryVariableNames(cache.GetCurrentInstanceId())
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	return dataResponse(data.Event, names)
}

func getDirectoryByParent(data *webStruct.MessageData, item interface{}) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "no id")
	}
	filter := map[string]customorm.FilterFields{"Parent": {Flag: true, UseValue: true, Value: data.Id}}

	res, err := intermediateDB.GetByValuesAsMap(
		item,
		filter,
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{Data: res, MessageType: data.Event}
}

func getDirectoryByParents(data *webStruct.MessageData, item interface{}) webStruct.UserResponse {
	if len(data.IntSlice) == 0 {
		return invalidRequestResponse(data.Event, "no id")
	}
	filter := map[string]customorm.FilterFields{"Parent": {Flag: true, UseValue: true, Value: data.IntSlice, Operand: "IN"}}

	res, err := intermediateDB.GetByValuesAsMap(
		item,
		filter,
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{Data: res, MessageType: data.Event}
}

func getDirectoryById(data *webStruct.MessageData, item interface{}) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "no id")
	}

	res, err := intermediateDB.GetByIdArg(item, data.Id)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{Data: res, MessageType: data.Event}
}

func importDirectory(data *webStruct.MessageData) webStruct.UserResponse {
	fsesl.GetXMLDirectory()
	return successResponse(data.Event)
}

func ImportXMLDomain(data *webStruct.MessageData) webStruct.UserResponse {
	if data.File == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	err := fsesl.ParseDirectoryXML(data.File)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	//items := pbxcache.GetDomains()

	return successResponse(data.Event)
}

func addNewUser(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.Name == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}
	domainI, err := intermediateDB.GetByIdFromDB(&altStruct.DirectoryDomain{Id: data.Id})
	if err != nil {
		return notFoundResponse(data.Event, "domain not found")
	}
	domain, ok := domainI.(altStruct.DirectoryDomain)
	if !ok {
		return notFoundResponse(data.Event, "profile not found")
	}
	if data.Bulk > 100 {
		return invalidRequestResponse(data.Event, "too many at once")
	}
	if data.Bulk > 1 {
		counter := 0
		items := map[int64]interface{}{}
		re := regexp.MustCompile("[0-9]+")
		starts := re.FindAllString(data.Name, -1)
		i := 0
		if len(starts) != 0 {
			i, err = strconv.Atoi(starts[len(starts)-1])
		}
		userNamePrefix := ""
		userNameSuffix := ""
		if i != 0 {
			nameParts := strings.Split(data.Name, strconv.Itoa(i))
			for key, part := range nameParts {
				if key == len(nameParts)-1 {
					userNameSuffix = part
					break
				}
				if key != len(nameParts)-2 {
					part += strconv.Itoa(i)
				}
				userNamePrefix += part
			}
		}
		top := data.Bulk + i
		for ; i < top; i++ {
			userName := userNamePrefix + strconv.Itoa(i) + userNameSuffix
			res, err := altData.SetDirectoryDomainUser(domain.Id, userName, "", "", "")
			if err != nil {
				continue
			}

			userI, err := intermediateDB.GetByIdFromDB(&altStruct.DirectoryDomainUser{Id: res})
			if err != nil {
				continue
			}
			dUser, ok := userI.(altStruct.DirectoryDomainUser)
			if !ok {
				continue
			}
			counter++
			items[dUser.Id] = dUser
		}
		return webStruct.UserResponse{Data: &items, MessageType: data.Event, Total: &counter}
	}

	res, err := altData.SetDirectoryDomainUser(domain.Id, data.Name, "", "", "")
	if err != nil {
		return addNamedItemErrorResponse(data.Event, err)
	}

	userI, err := intermediateDB.GetByIdFromDB(&altStruct.DirectoryDomainUser{Id: res})
	if err != nil {
		return operationFailedResponse(data.Event, "user not added")
	}
	dUser, ok := userI.(altStruct.DirectoryDomainUser)
	if !ok {
		return operationFailedResponse(data.Event, "user not added")
	}

	item := map[int64]interface{}{dUser.Id: dUser}

	return webStruct.UserResponse{Data: &item, MessageType: data.Event}
}

func ImportXMLDomainUser(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.File == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	domainI, err := intermediateDB.GetByIdFromDB(&altStruct.DirectoryDomain{Id: data.Id})
	if err != nil {
		return notFoundResponse(data.Event, "domain not found")
	}
	domain, ok := domainI.(altStruct.DirectoryDomain)
	if !ok {
		return notFoundResponse(data.Event, "profile not found")
	}
	err = fsesl.ParseDirectoryUsersXML(domain.Id, data.File)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return successResponse(data.Event)
}
