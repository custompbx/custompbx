package web

import (
	"custompbx/altStruct"
	"custompbx/cdrDb"
	"custompbx/cfg"
	"custompbx/daemonCache"
	"custompbx/db"
	"custompbx/intermediateDB"
	"custompbx/webStruct"
	"custompbx/xmlcurl"
	"errors"
	"log"
	"net/url"
	"strconv"
	"strings"

	"custompbx/webcache"

	"github.com/google/uuid"
)

func getCDR(data *webStruct.MessageData) webStruct.UserResponse {
	limit, offset := normalizePaginationWithBounds(data.DBRequest.Limit, data.DBRequest.Offset, 25, 250)
	cdr, total, err := cdrDb.GetList(data.OperationContext(), limit, offset, data.DBRequest.Filters, data.DBRequest.Order)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if data.InstanceID != nil {
		recordColumn := webcache.GetWebSetting(webcache.CdrFileServeColumn)
		for _, record := range cdr {
			if file, ok := record[recordColumn].(string); ok && strings.HasPrefix(file, "./cdr/records/") {
				file = strings.TrimLeft(strings.TrimPrefix(file, "./cdr/records/"), "/")
				if file == "" {
					continue
				}
				params := url.Values{"instance_id": {strconv.FormatInt(*data.InstanceID, 10)}, "path": {file}}
				record[recordColumn] = InstanceRecordingPath + "?" + params.Encode()
			}
		}
	}
	return webStruct.UserResponse{CDR: &cdr, Total: &total, MessageType: data.Event}
}

func prepareCallMonitor(data *webStruct.MessageData) webStruct.UserResponse {
	channelID, err := uuid.Parse(data.Uuid)
	if err != nil || channelID == uuid.Nil {
		return invalidRequestResponse(data.Event, "invalid call ID")
	}
	user := data.Context.User
	if !user.SipId.Valid {
		return invalidRequestResponse(data.Event, "web phone is not configured")
	}
	var destination string
	if data.PeerSessionHash != "" {
		destination, err = xmlcurl.PrepareDelegatedCallMonitor(data.OperationContext(), channelID, user.Id, data.PeerSessionHash)
	} else {
		destination, err = xmlcurl.PrepareCallMonitor(data.OperationContext(), channelID, user.Id, db.HashToken(data.Token))
	}
	switch {
	case errors.Is(err, xmlcurl.ErrMonitorAccess):
		return codedErrorResponse(data.Event, errorCodePermissionDenied, err.Error(), false)
	case errors.Is(err, xmlcurl.ErrMonitorCallEnded):
		return notFoundResponse(data.Event, err.Error())
	case err != nil:
		log.Printf("component=call_monitor operation=prepare user_id=%d error_type=%T", user.Id, err)
		return operationFailedResponse(data.Event, "could not prepare call monitoring")
	}
	return dataResponse(data.Event, map[string]string{"destination": destination})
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
