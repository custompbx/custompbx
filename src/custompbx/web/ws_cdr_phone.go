package web

import (
	"custompbx/altStruct"
	"custompbx/cdrDb"
	"custompbx/cfg"
	"custompbx/daemonCache"
	"custompbx/intermediateDB"
	"custompbx/webStruct"
	"strconv"
)

func getCDR(data *webStruct.MessageData) webStruct.UserResponse {
	limit := data.DBRequest.Limit
	if limit == 0 || limit > 250 {
		limit = 25
	}
	offset := data.DBRequest.Offset * limit
	cdr, err := cdrDb.GetList(limit, offset, data.DBRequest.Filters, data.DBRequest.Order)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	/*
		if cdr == nil {
			return webStruct.UserResponse{Error: "nothing", MessageType: data.Event}
		}*/

	return webStruct.UserResponse{CDR: &cdr, MessageType: data.Event}
}

func getPhoneCreds(data *webStruct.MessageData) webStruct.UserResponse {
	if !data.Context.User.SipId.Valid {
		return notFoundResponse(data.Event, "no config")
	}

	userI, err := intermediateDB.GetByIdFromDB(&altStruct.DirectoryDomainUser{Id: data.Context.User.SipId.Int64})
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if userI == nil {
		return notFoundResponse(data.Event, "user not found")
	}
	directoryUser, ok := userI.(altStruct.DirectoryDomainUser)
	if !ok {
		return notFoundResponse(data.Event, "user not found")
	}

	param, err := intermediateDB.GetByValue(
		&altStruct.DirectoryDomainUserParameter{Name: "password", Parent: &directoryUser},
		map[string]bool{"Parent": true, "Name": true},
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if len(param) == 0 {
		return notFoundResponse(data.Event, "user password not found")
	}
	directoryUserParam, ok := param[0].(altStruct.DirectoryDomainUserParameter)
	if !ok {
		return notFoundResponse(data.Event, "user not found")
	}

	domainI, err := intermediateDB.GetByIdFromDB(&altStruct.DirectoryDomain{Id: directoryUser.Parent.Id})
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if domainI == nil {
		return notFoundResponse(data.Event, "user domain not found")
	}
	domain, ok := domainI.(altStruct.DirectoryDomain)
	if !ok {
		return notFoundResponse(data.Event, "user domain not found")
	}

	password := directoryUserParam.Value

	if password == "" {
		paramI, err := intermediateDB.GetByValue(
			&altStruct.DirectoryDomainParameter{Name: "password", Parent: &domain},
			map[string]bool{"Parent": true, "Name": true},
		)
		if err != nil {
			return dependencyErrorResponse(data.Event, err)
		}
		if len(paramI) == 0 {
			return notFoundResponse(data.Event, "domain directory password not found")
		}
		domainParam, ok := paramI[0].(altStruct.DirectoryDomainParameter)
		if !ok {
			return notFoundResponse(data.Event, "domain directory not found")
		}

		password = domainParam.Value
	}
	if password == "" || (data.Context.User.Ws == "" && data.Context.User.VertoWs == "") /*|| user.Stun == ""*/ {
		return invalidRequestResponse(data.Event, "no enough params params")
	}

	creds := webStruct.PhoneCreds{}
	creds.UserName = directoryUser.Name
	creds.Password = password
	creds.Domain = domain.Name
	creds.WebRTCLib = data.Context.User.WebRTCLib
	creds.Ws = data.Context.User.Ws
	creds.VertoWs = data.Context.User.VertoWs
	creds.Stun = data.Context.User.Stun
	if creds.Stun == "" && daemonCache.StunAvailable() {
		creds.Stun = "stun:" + cfg.CustomPbx.Web.Host + ":" + strconv.Itoa(cfg.CustomPbx.Web.StunPort)
	}

	return webStruct.UserResponse{PhoneCreds: &creds, MessageType: data.Event}
}
