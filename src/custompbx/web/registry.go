package web

import (
	"custompbx/altData"
	"custompbx/altStruct"
	"custompbx/cache"
	"custompbx/intermediateDB"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"fmt"
	"strconv"
	"sync"
	"sync/atomic"
	"time"
)

type eventHandler func(*webStruct.MessageData) webStruct.UserResponse
type contextEventHandler func(*webStruct.MessageData, *webStruct.WsContext) webStruct.UserResponse
type accessGroups func() []int

type authorizationPolicy string

const (
	policyAdminOnly     authorizationPolicy = "admin_only"
	policyAdminManager  authorizationPolicy = "admin_manager"
	policyAuthenticated authorizationPolicy = "authenticated"
	policyCustom        authorizationPolicy = "custom"
)

type registeredEvent struct {
	handler   contextEventHandler
	groups    accessGroups
	policy    authorizationPolicy
	workspace bool
}

type handlerRegistry struct {
	mx                sync.RWMutex
	events            map[string]registeredEvent
	requests          atomic.Uint64
	failures          atomic.Uint64
	denied            atomic.Uint64
	latency           atomic.Uint64
	registerWorkspace bool
}

type RegistryMetrics struct {
	Requests            uint64  `json:"requests"`
	Failures            uint64  `json:"failures"`
	AuthorizationDenied uint64  `json:"authorization_denied"`
	TotalHandlerTimeMS  float64 `json:"total_handler_time_ms"`
}

func newHandlerRegistry() *handlerRegistry {
	return &handlerRegistry{events: make(map[string]registeredEvent)}
}

func (r *handlerRegistry) Register(name string, handler eventHandler, groups accessGroups) error {
	if handler == nil {
		return fmt.Errorf("invalid event registration %q", name)
	}
	return r.RegisterWithContext(name, func(data *webStruct.MessageData, _ *webStruct.WsContext) webStruct.UserResponse {
		return handler(data)
	}, groups)
}

func (r *handlerRegistry) RegisterWithContext(name string, handler contextEventHandler, groups accessGroups) error {
	if name == "" || handler == nil || groups == nil {
		return fmt.Errorf("invalid event registration %q", name)
	}
	r.mx.Lock()
	defer r.mx.Unlock()
	if _, exists := r.events[name]; exists {
		return fmt.Errorf("event %q already registered", name)
	}
	r.events[name] = registeredEvent{
		handler: handler, groups: groups, policy: classifyAuthorizationPolicy(groups()), workspace: r.registerWorkspace,
	}
	return nil
}

func classifyAuthorizationPolicy(groups []int) authorizationPolicy {
	wanted := make(map[int]struct{}, len(groups))
	for _, group := range groups {
		wanted[group] = struct{}{}
	}
	hasExactGroups := func(expected ...int) bool {
		if len(wanted) != len(expected) {
			return false
		}
		for _, group := range expected {
			if _, ok := wanted[group]; !ok {
				return false
			}
		}
		return true
	}

	switch {
	case hasExactGroups(mainStruct.GetAdminId()):
		return policyAdminOnly
	case hasExactGroups(mainStruct.GetAdminId(), mainStruct.GetManagerId()):
		return policyAdminManager
	case hasExactGroups(mainStruct.GetAdminId(), mainStruct.GetManagerId(), mainStruct.GetUserId()):
		return policyAuthenticated
	default:
		return policyCustom
	}
}

func (r *handlerRegistry) Dispatch(data *webStruct.MessageData, wsContext *webStruct.WsContext) (webStruct.UserResponse, bool) {
	if data == nil {
		return webStruct.UserResponse{}, false
	}
	r.mx.RLock()
	event, ok := r.events[data.Event]
	r.mx.RUnlock()
	if !ok {
		return webStruct.UserResponse{}, false
	}
	started := time.Now()
	r.requests.Add(1)
	defer func() { r.latency.Add(uint64(time.Since(started))) }()
	if resp := checkAccessGroup(data, event.groups()); resp != nil {
		r.denied.Add(1)
		return *resp, true
	}
	response := correlateEventResponse(data.Event, event.handler(data, wsContext))
	if response.Error != "" {
		r.failures.Add(1)
	}
	return response, true
}

func (r *handlerRegistry) Metrics() RegistryMetrics {
	return RegistryMetrics{
		Requests:            r.requests.Load(),
		Failures:            r.failures.Load(),
		AuthorizationDenied: r.denied.Load(),
		TotalHandlerTimeMS:  float64(r.latency.Load()) / float64(time.Millisecond),
	}
}

// correlateEventResponse makes every registered operation terminal and
// attributable to the request that produced it. Individual handlers may omit
// MessageType (or return the historical generic "none" on an error); clients
// must still be able to clear the loading state for the original operation.
func correlateEventResponse(event string, response webStruct.UserResponse) webStruct.UserResponse {
	if response.MessageType == "" || (response.Error != "" && response.MessageType == "none") {
		response.MessageType = event
	}
	if response.Error != "" && response.ErrorCode == "" {
		response.ErrorCode, response.Retryable = classifyOperationError(response.Error)
	}
	return response
}

func (r *handlerRegistry) Has(name string) bool {
	r.mx.RLock()
	defer r.mx.RUnlock()
	_, ok := r.events[name]
	return ok
}

func (r *handlerRegistry) allowedGroups(name string) []int {
	r.mx.RLock()
	event, ok := r.events[name]
	r.mx.RUnlock()
	if !ok {
		return nil
	}
	return event.groups()
}

func (r *handlerRegistry) Policy(name string) (authorizationPolicy, bool) {
	r.mx.RLock()
	defer r.mx.RUnlock()
	event, ok := r.events[name]
	if !ok {
		return "", false
	}
	return event.policy, true
}

func (r *handlerRegistry) EventNames() []string {
	r.mx.RLock()
	defer r.mx.RUnlock()
	names := make([]string, 0, len(r.events))
	for name := range r.events {
		names = append(names, name)
	}
	return names
}

func mustRegister(r *handlerRegistry, name string, handler eventHandler, groups accessGroups) {
	if err := r.Register(name, handler, groups); err != nil {
		panic(err)
	}
}

func mustRegisterAdmin(r *handlerRegistry, name string, handler eventHandler, overrides map[string]eventHandler) {
	mustRegister(r, name, registeredHandler(name, handler, overrides), adminOnly)
}

func mustRegisterAdminOrManager(r *handlerRegistry, name string, handler eventHandler, overrides map[string]eventHandler) {
	mustRegister(r, name, registeredHandler(name, handler, overrides), adminOrManager)
}

func registeredHandler(name string, fallback eventHandler, overrides map[string]eventHandler) eventHandler {
	if overrides == nil {
		return fallback
	}
	if handler, ok := overrides[name]; ok {
		return handler
	}
	return fallback
}

func (r *handlerRegistry) maySubscribe(user *mainStruct.WebUser, name string) bool {
	if user == nil {
		return false
	}
	group := mainStruct.GetWebUserGroup(user.GroupId)
	return group.ValidateGroupAccess(r.allowedGroups(name))
}

func (r *handlerRegistry) subscribe(data *webStruct.MessageData, wsContext *webStruct.WsContext, persistent bool) webStruct.UserResponse {
	if len(data.ArrVal) > 10 || len(data.ArrVal) == 0 {
		return invalidRequestResponse(data.Event, "can't subscribe!")
	}
	// Older clients can send lists containing events for other views. Keep
	// the authorized entries and apply the replacement only when one is valid.
	names := make([]string, 0, len(data.ArrVal))
	for _, name := range data.ArrVal {
		if r.maySubscribe(data.Context.User, name) {
			names = append(names, name)
		}
	}
	if len(names) == 0 {
		return codedErrorResponse(data.Event, errorCodePermissionDenied, "access denied", false)
	}
	if persistent {
		for _, name := range names {
			wsContext.Subscriptions.SetPersistent(name)
		}
	} else {
		wsContext.Subscriptions.Clear()
		for _, name := range names {
			wsContext.Subscriptions.Set(name)
		}
	}
	return webStruct.UserResponse{MessageType: data.Event}
}

func unsubscribe(data *webStruct.MessageData, wsContext *webStruct.WsContext) webStruct.UserResponse {
	if data.Name != "" {
		wsContext.Subscriptions.Del(data.Name)
	} else {
		wsContext.Subscriptions.Clear()
	}
	return webStruct.UserResponse{MessageType: eventSubscriptionList}
}

func updateSettings(data *webStruct.MessageData) webStruct.UserResponse {
	if err := data.Payload.Web.NormalizeAndValidateOrigins(); err != nil {
		return invalidRequestResponse("settings", err.Error())
	}
	data.Payload.Web.Route = normalizeRoute(data.Payload.Web.Route)
	data.Payload.XMLCurl.Route = normalizeRoute(data.Payload.XMLCurl.Route)
	return setSettings(data)
}

func buildCoreEvents(overrides map[string]eventHandler) *handlerRegistry {
	r := newHandlerRegistry()
	registerCoreSystemEvents(r, overrides)
	registerCoreWebUserEvents(r, overrides)
	r.registerWorkspace = true
	registerCoreDirectoryTemplateEvents(r, overrides)
	r.markPanelOperations(eventUpdateWebUserGroup, eventGetWebDirUserTemplates, eventAddWebDirUserTemplate,
		eventDelWebDirUserTemplate, eventUpdateWebDirUserTemplate, eventSwitchWebDirUserTemplate, eventGetWebDirUserTplParams,
		eventAddWebDirUserTplParam, eventDelWebDirUserTplParam, eventUpdateWebDirUserTplParam, eventSwitchWebDirUserTplParam,
		eventGetWebDirUserTplVars, eventAddWebDirUserTplVar, eventDelWebDirUserTplVar, eventUpdateWebDirUserTplVar, eventSwitchWebDirUserTplVar)
	registerCoreDirectoryDomainEvents(r, overrides)
	registerCoreModuleEvents(r, overrides)
	registerCoreACLEvents(r, overrides)
	registerCoreSofiaEvents(r, overrides)
	registerCoreCDREvents(r, overrides)
	registerCoreLCREvents(r, overrides)
	registerCoreVertoConfigEvents(r, overrides)
	registerCoreSimpleModuleSettingEvents(r, overrides)
	registerCorePostSwitchEvents(r, overrides)
	registerCoreDirectoryConfigEvents(r, overrides)
	registerCoreFifoEvents(r, overrides)
	registerCoreTelephonyModuleEvents(r, overrides)
	registerCoreConferenceEvents(r, overrides)
	registerCoreRemainingConfigEvents(r, overrides)
	r.registerWorkspace = false
	registerCoreConversationEvents(r, overrides)
	r.registerWorkspace = true
	registerCoreDialplanEvents(r, overrides)
	registerCoreDebugEvents(r, overrides)
	r.registerWorkspace = false
	registerCoreAuthTokenEvents(r, overrides)
	registerCoreSubscriptionEvents(r)
	r.markWorkspaceOperations(webStruct.GetDashboard, eventGetCDR, eventGetHEP, eventGetHEPDetails, eventGetLogs,
		eventGetFSCLICommands, eventSendFSCLICommand, eventRealFSCLIConnect, eventRealFSCLICommand,
		eventGetWebSettings, eventSaveWebSettings, eventGetWebUsersByDirectory, eventGetInstanceConnection, eventSetInstanceConnection,
		eventGetPhoneCreds, eventPrepareCallMonitor)
	return r
}

func registerCoreSystemEvents(r *handlerRegistry, overrides map[string]eventHandler) {
	mustRegister(r, eventGetSettings, registeredHandler(eventGetSettings, checkSettings, overrides), adminOnly)
	mustRegister(r, eventSetSettings, registeredHandler(eventSetSettings, updateSettings, overrides), adminOnly)
	mustRegister(r, webStruct.GetDashboard, registeredHandler(webStruct.GetDashboard, getDashboardData, overrides), adminOnly)
	mustRegister(r, eventGetInstances, registeredHandler(eventGetInstances, GetInstances, overrides), adminOnly)
	mustRegister(r, eventGetAvailableInstances, registeredHandler(eventGetAvailableInstances, r.getAvailableInstances, overrides), onlyAdminManagerAndUserGroup)
	mustRegisterAdmin(r, eventGetInstanceReaders, getInstanceReaders, overrides)
	mustRegisterAdmin(r, eventSetInstanceReadAccess, setInstanceReadAccess, overrides)
	mustRegisterAdmin(r, eventSetInstancePhone, setInstancePhone, overrides)
	mustRegisterAdmin(r, eventGetInstanceConnection, getInstanceConnection, overrides)
	mustRegisterAdmin(r, eventSetInstanceConnection, setInstanceConnection, overrides)
	mustRegister(r, eventUpdateInstanceDescription, registeredHandler(eventUpdateInstanceDescription, UpdateInstanceDescription, overrides), adminOnly)
	mustRegister(r, eventGetWebSettings, registeredHandler(eventGetWebSettings, GetWebSettings, overrides), adminOnly)
	mustRegister(r, eventSaveWebSettings, registeredHandler(eventSaveWebSettings, SaveWebSettings, overrides), adminOnly)
	mustRegister(r, eventGetCDR, registeredHandler(eventGetCDR, getCDR, overrides), adminOnly)
	mustRegister(r, eventGetHEP, registeredHandler(eventGetHEP, getHEP, overrides), adminOnly)
	mustRegister(r, eventGetHEPDetails, registeredHandler(eventGetHEPDetails, GetHEPDetails, overrides), adminOnly)
	mustRegister(r, eventGetLogs, registeredHandler(eventGetLogs, GetLogs, overrides), adminOnly)
	mustRegister(r, eventGetPhoneCreds, registeredHandler(eventGetPhoneCreds, getPhoneCreds, overrides), adminOnly)
	mustRegisterAdmin(r, eventPrepareCallMonitor, prepareCallMonitor, overrides)
	mustRegister(r, eventSendFSCLICommand, registeredHandler(eventSendFSCLICommand, runCLICommand, overrides), adminOnly)
	mustRegisterAdmin(r, eventGetFSCLICommands, getFSCLICommands, overrides)
	mustRegister(r, eventRealFSCLIConnect, registeredHandler(eventRealFSCLIConnect, RealFSCLIConnect, overrides), adminOnly)
	mustRegister(r, eventRealFSCLICommand, registeredHandler(eventRealFSCLICommand, RealFSCLICommand, overrides), adminOnly)
}

func registerCoreWebUserEvents(r *handlerRegistry, overrides map[string]eventHandler) {
	mustRegister(r, eventSettingsUsersGet, registeredHandler(eventSettingsUsersGet, getWebUsers, overrides), adminOnly)
	mustRegister(r, eventGetWebUsersByDirectory, registeredHandler(eventGetWebUsersByDirectory, GetWebUsersByDirectory, overrides), adminOnly)
	mustRegister(r, eventSettingsUsersAdd, registeredHandler(eventSettingsUsersAdd, addWebUsers, overrides), adminOnly)
	mustRegister(r, eventSettingsUsersRename, registeredHandler(eventSettingsUsersRename, renameWebUsers, overrides), adminOnly)
	mustRegister(r, eventSettingsUsersDelete, registeredHandler(eventSettingsUsersDelete, deleteWebUsers, overrides), adminOnly)
	mustRegister(r, eventSettingsUsersSwitch, registeredHandler(eventSettingsUsersSwitch, switchWebUser, overrides), adminOnly)
	mustRegister(r, eventSettingsUsersUpdatePass, registeredHandler(eventSettingsUsersUpdatePass, updateWebUsersPassword, overrides), onlyAdminManagerAndUserGroup)
	mustRegister(r, eventSettingsUsersUpdateLang, registeredHandler(eventSettingsUsersUpdateLang, updateWebUsersLang, overrides), adminOnly)
	mustRegister(r, eventSettingsUsersUpdateLocale, registeredHandler(eventSettingsUsersUpdateLocale, updateWebUsersLocale, overrides), onlyAdminManagerAndUserGroup)
	mustRegister(r, eventSettingsUsersUpdateSip, registeredHandler(eventSettingsUsersUpdateSip, updateWebUsersSipUser, overrides), adminOnly)
	mustRegister(r, eventSettingsUsersUpdateWS, registeredHandler(eventSettingsUsersUpdateWS, updateWebUsersWs, overrides), onlyAdminManagerAndUserGroup)
	mustRegister(r, eventSettingsUsersUpdateVerto, registeredHandler(eventSettingsUsersUpdateVerto, updateWebUsersVertoWs, overrides), onlyAdminManagerAndUserGroup)
	mustRegister(r, eventSettingsUsersUpdateRTC, registeredHandler(eventSettingsUsersUpdateRTC, UpdateWebUserWebRTCLib, overrides), onlyAdminManagerAndUserGroup)
	mustRegister(r, eventSettingsUsersUpdateStun, registeredHandler(eventSettingsUsersUpdateStun, updateWebUsersStun, overrides), onlyAdminManagerAndUserGroup)
	mustRegister(r, eventSettingsUsersUpdateAvatar, registeredHandler(eventSettingsUsersUpdateAvatar, updateWebUsersAvatar, overrides), onlyAdminManagerAndUserGroup)
	mustRegister(r, eventSettingsUsersClearAvatar, registeredHandler(eventSettingsUsersClearAvatar, clearWebUsersAvatar, overrides), onlyAdminManagerAndUserGroup)
}

func registerCoreDirectoryTemplateEvents(r *handlerRegistry, overrides map[string]eventHandler) {
	mustRegisterAdmin(r, eventUpdateWebUserGroup, UpdateWebUserGroup, overrides)
	mustRegisterAdmin(r, eventGetWebDirUserTemplates, GetWebDirectoryUsersTemplates, overrides)
	mustRegisterAdmin(r, eventAddWebDirUserTemplate, AddWebDirectoryUsersTemplate, overrides)
	mustRegisterAdmin(r, eventDelWebDirUserTemplate, DelWebDirectoryUsersTemplate, overrides)
	mustRegisterAdmin(r, eventUpdateWebDirUserTemplate, UpdateWebDirectoryUsersTemplate, overrides)
	mustRegisterAdmin(r, eventSwitchWebDirUserTemplate, SwitchWebDirectoryUsersTemplate, overrides)
	mustRegisterAdmin(r, eventGetWebDirUserTplParams, GetWebDirectoryUsersTemplateParameters, overrides)
	mustRegisterAdmin(r, eventAddWebDirUserTplParam, AddWebDirectoryUsersTemplateParameter, overrides)
	mustRegisterAdmin(r, eventDelWebDirUserTplParam, DelWebDirectoryUsersTemplateParameter, overrides)
	mustRegisterAdmin(r, eventSwitchWebDirUserTplParam, SwitchWebDirectoryUsersTemplateParameter, overrides)
	mustRegisterAdmin(r, eventUpdateWebDirUserTplParam, UpdateWebDirectoryUsersTemplateParameter, overrides)
	mustRegisterAdmin(r, eventGetWebDirUserTplVars, GetWebDirectoryUsersTemplateVariables, overrides)
	mustRegisterAdmin(r, eventAddWebDirUserTplVar, AddWebDirectoryUsersTemplateVariable, overrides)
	mustRegisterAdmin(r, eventDelWebDirUserTplVar, DelWebDirectoryUsersTemplateVariable, overrides)
	mustRegisterAdmin(r, eventSwitchWebDirUserTplVar, SwitchWebDirectoryUsersTemplateVariable, overrides)
	mustRegisterAdmin(r, eventUpdateWebDirUserTplVar, UpdateWebDirectoryUsersTemplateVariable, overrides)
	mustRegisterAdminOrManager(r, eventGetWebDirUserTplList, GetWebDirectoryUsersTemplatesList, overrides)
	mustRegisterAdminOrManager(r, eventGetWebDirUserTplForm, GetWebDirectoryUsersTemplateForm, overrides)
	mustRegisterAdminOrManager(r, eventCreateWebDirUserByTpl, CreateWebDirectoryUsersByTemplate, overrides)
}

func registerCoreDirectoryDomainEvents(r *handlerRegistry, overrides map[string]eventHandler) {
	mustRegisterAdmin(r, eventDirDomainsGet, getDirectoryDomains, overrides)
	mustRegisterAdmin(r, eventDirVariableNamesGet, getDirectoryVariableNames, overrides)
	mustRegisterAdmin(r, eventDirImport, importDirectory, overrides)
	mustRegisterAdmin(r, eventDirDomainImportXML, importDirectoryXMLDomain, overrides)
	mustRegisterAdmin(r, eventDirDomainAdd, addDirectoryDomain, overrides)
	mustRegisterAdmin(r, eventDirDomainRename, renameDirectoryDomain, overrides)
	mustRegisterAdmin(r, eventDirDomainSwitch, switchDirectoryDomain, overrides)
	mustRegisterAdmin(r, eventDirDomainDelete, deleteDirectoryDomain, overrides)
	mustRegisterAdmin(r, eventDirDomainDetails, getDirectoryDomainDetails, overrides)
	mustRegisterAdmin(r, eventDirDomainAddParam, addDirectoryDomainParameter, overrides)
	mustRegisterAdmin(r, eventDirDomainUpdateParam, updateDirectoryDomainParameter, overrides)
	mustRegisterAdmin(r, eventDirDomainSwitchParam, switchDirectoryDomainParameter, overrides)
	mustRegisterAdmin(r, eventDirDomainDeleteParam, deleteDirectoryDomainParameter, overrides)
	mustRegisterAdmin(r, eventDirDomainAddVar, addDirectoryDomainVariable, overrides)
	mustRegisterAdmin(r, eventDirDomainUpdateVar, updateDirectoryDomainVariable, overrides)
	mustRegisterAdmin(r, eventDirDomainSwitchVar, switchDirectoryDomainVariable, overrides)
	mustRegisterAdmin(r, eventDirDomainDeleteVar, deleteDirectoryDomainVariable, overrides)
	mustRegisterAdmin(r, webStruct.GetDirectoryUser, getDirectoryUsers, overrides)
	mustRegisterAdmin(r, eventDirUserDetails, getDirectoryUserDetails, overrides)
	mustRegisterAdmin(r, eventDirUserAddParam, addDirectoryUserParameter, overrides)
	mustRegisterAdmin(r, eventDirUserAddVar, addDirectoryUserVariable, overrides)
	mustRegisterAdmin(r, eventDirUserDeleteParam, deleteDirectoryUserParameter, overrides)
	mustRegisterAdmin(r, eventDirUserDeleteVar, deleteDirectoryUserVariable, overrides)
	mustRegisterAdmin(r, eventDirUserUpdateParam, updateDirectoryUserParameter, overrides)
	mustRegisterAdmin(r, eventDirUserUpdateVar, updateDirectoryUserVariable, overrides)
	mustRegisterAdmin(r, eventDirUserUpdateCache, updateDirectoryUserCache, overrides)
	mustRegisterAdmin(r, eventDirUserUpdateCidr, updateDirectoryUserCidr, overrides)
	mustRegisterAdmin(r, eventDirUserUpdateNumberAlias, updateDirectoryUserNumberAlias, overrides)
	mustRegisterAdmin(r, eventDirUserAdd, addNewUser, overrides)
	mustRegisterAdmin(r, eventDirUserImportXML, importDirectoryXMLUser, overrides)
	mustRegisterAdmin(r, eventDirUserDelete, deleteDirectoryUser, overrides)
	mustRegisterAdmin(r, eventDirUserUpdateName, updateDirectoryUserName, overrides)
	mustRegisterAdmin(r, eventDirUserSwitch, switchDirectoryUser, overrides)
	mustRegisterAdmin(r, eventDirUserSwitchParam, switchDirectoryUserParameter, overrides)
	mustRegisterAdmin(r, eventDirUserSwitchVar, switchDirectoryUserVariable, overrides)
	mustRegisterAdmin(r, eventDirGroupsGet, getDirectoryGroups, overrides)
	mustRegisterAdmin(r, eventDirGroupUsersGet, getDirectoryGroupUsers, overrides)
	mustRegisterAdmin(r, eventDirGroupAdd, addDirectoryGroup, overrides)
	mustRegisterAdmin(r, eventDirGroupDelete, deleteDirectoryGroup, overrides)
	mustRegisterAdmin(r, eventDirGroupUpdateName, updateDirectoryGroupName, overrides)
	mustRegisterAdmin(r, eventDirGroupUserAdd, addDirectoryGroupUser, overrides)
	mustRegisterAdmin(r, eventDirGroupUserDelete, deleteDirectoryGroupUser, overrides)
	mustRegisterAdmin(r, eventDirUserGatewaysGet, getDirectoryUserGateways, overrides)
	mustRegisterAdmin(r, eventDirUserGatewayDetails, getDirectoryUserGatewayDetails, overrides)
	mustRegisterAdmin(r, eventDirUserGatewayAddParam, addDirectoryUserGatewayParameter, overrides)
	mustRegisterAdmin(r, eventDirUserGatewayDeleteParam, deleteDirectoryUserGatewayParameter, overrides)
	mustRegisterAdmin(r, eventDirUserGatewayUpdateParam, updateDirectoryUserGatewayParameter, overrides)
	mustRegisterAdmin(r, eventDirUserGatewaySwitchParam, switchDirectoryUserGatewayParameter, overrides)
	mustRegisterAdmin(r, eventDirUserGatewayAddVar, addDirectoryUserGatewayVariable, overrides)
	mustRegisterAdmin(r, eventDirUserGatewayUpdateVar, updateDirectoryUserGatewayVariable, overrides)
	mustRegisterAdmin(r, eventDirUserGatewaySwitchVar, switchDirectoryUserGatewayVariable, overrides)
	mustRegisterAdmin(r, eventDirUserGatewayDeleteVar, deleteDirectoryUserGatewayVariable, overrides)
	mustRegisterAdmin(r, eventDirUserGatewayAdd, addDirectoryUserGateway, overrides)
	mustRegisterAdmin(r, eventDirUserGatewayDelete, deleteDirectoryUserGateway, overrides)
	mustRegisterAdmin(r, eventDirUserGatewayUpdateName, updateDirectoryUserGatewayName, overrides)
}

func getDirectoryDomains(data *webStruct.MessageData) webStruct.UserResponse {
	data.Id = cache.GetCurrentInstanceId()
	return getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomain{}, adminOnly())
}

func importDirectoryXMLDomain(data *webStruct.MessageData) webStruct.UserResponse {
	resp := ImportXMLDomain(data)
	if resp.Error != "" {
		return resp
	}
	return getDirectoryDomains(data)
}

func addDirectoryDomain(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, setConfig, &altStruct.DirectoryDomain{Name: data.Name, Enabled: true, Parent: &mainStruct.FsInstance{Id: cache.GetCurrentInstanceId()}}, adminOnly())
}

func renameDirectoryDomain(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomain{Id: data.Id, Name: data.Name}, []string{"Name"}}, adminOnly())
}

func switchDirectoryDomain(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomain{Id: data.Id, Enabled: *data.Enabled}, []string{"Enabled"}}, adminOnly())
}

func deleteDirectoryDomain(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomain{Id: data.Id}, adminOnly())
}

func getDirectoryDomainDetails(data *webStruct.MessageData) webStruct.UserResponse {
	resp1 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomainParameter{}, adminOnly())
	resp2 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomainVariable{}, adminOnly())
	return webStruct.UserResponse{MessageType: data.Event, Data: struct {
		S   interface{} `json:"parameters"`
		Sch interface{} `json:"variables"`
	}{S: resp1.Data, Sch: resp2.Data}}
}

func addDirectoryDomainParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, setConfig, &altStruct.DirectoryDomainParameter{Name: data.Name, Value: data.Value, Enabled: true, Parent: &altStruct.DirectoryDomain{Id: data.Id}}, adminOnly())
}

func updateDirectoryDomainParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainParameter{Id: data.Id, Name: data.Name, Value: data.Value}, []string{"Name", "Value"}}, adminOnly())
}

func switchDirectoryDomainParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainParameter{Id: data.Id, Enabled: *data.Enabled}, []string{"Enabled"}}, adminOnly())
}

func deleteDirectoryDomainParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomainParameter{Id: data.Id}, adminOnly())
}

func addDirectoryDomainVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, setConfig, &altStruct.DirectoryDomainVariable{Name: data.Name, Value: data.Value, Enabled: true, Parent: &altStruct.DirectoryDomain{Id: data.Id}}, adminOnly())
}

func updateDirectoryDomainVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainVariable{Id: data.Id, Name: data.Name, Value: data.Value}, []string{"Name", "Value"}}, adminOnly())
}

func switchDirectoryDomainVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainVariable{Id: data.Id, Enabled: *data.Enabled}, []string{"Enabled"}}, adminOnly())
}

func deleteDirectoryDomainVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomainVariable{Id: data.Id}, adminOnly())
}

func getDirectoryUsers(data *webStruct.MessageData) webStruct.UserResponse {
	data.Id = cache.GetCurrentInstanceId()
	resp1 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomain{}, adminOnly())
	domains, ok := resp1.Data.(map[int64]interface{})
	if !ok {
		return notFoundResponse(data.Event, "domains not found")
	}
	var ids []int64
	for _, d := range domains {
		domain, ok := d.(altStruct.DirectoryDomain)
		if !ok || domain.Id == 0 {
			continue
		}
		ids = append(ids, domain.Id)
	}
	data.IntSlice = ids
	resp2 := getUserForConfig(data, getDirectoryByParents, &altStruct.DirectoryDomainUser{}, adminOnly())
	users, ok := resp2.Data.(map[int64]interface{})
	if !ok {
		return notFoundResponse(data.Event, "users not found")
	}
	directoryCache := cache.GetDirectoryCache()
	for k, u := range users {
		user, ok := u.(altStruct.DirectoryDomainUser)
		if !ok || user.Id == 0 {
			continue
		}
		directoryCache.UserCache.ApplyToUser(&user)
		users[k] = user
	}

	return webStruct.UserResponse{MessageType: data.Event, Data: struct {
		S   interface{} `json:"domains"`
		Sch interface{} `json:"directory_users"`
	}{S: resp1.Data, Sch: users}}
}

func getDirectoryUserDetails(data *webStruct.MessageData) webStruct.UserResponse {
	userMsg := getUserForConfig(data, getDirectoryById, &altStruct.DirectoryDomainUser{}, adminOnly())
	user, ok := userMsg.Data.(altStruct.DirectoryDomainUser)
	if !ok {
		return notFoundResponse(data.Event, "user not found")
	}
	resp1 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomainUserParameter{}, adminOnly())
	resp2 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomainUserVariable{}, adminOnly())
	return webStruct.UserResponse{MessageType: data.Event, Data: struct {
		A interface{} `json:"parameters"`
		B interface{} `json:"variables"`
		C interface{} `json:"user"`
	}{A: resp1.Data, B: resp2.Data, C: user}}
}

func addDirectoryUserParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, setConfig, &altStruct.DirectoryDomainUserParameter{Name: data.Name, Value: data.Value, Enabled: true, Parent: &altStruct.DirectoryDomainUser{Id: data.Id}}, adminOnly())
}

func addDirectoryUserVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, setConfig, &altStruct.DirectoryDomainUserVariable{Name: data.Name, Value: data.Value, Enabled: true, Parent: &altStruct.DirectoryDomainUser{Id: data.Id}}, adminOnly())
}

func deleteDirectoryUserParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomainUserParameter{Id: data.Id}, adminOnly())
}

func deleteDirectoryUserVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomainUserVariable{Id: data.Id}, adminOnly())
}

func updateDirectoryUserParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUserParameter{Id: data.Id, Name: data.Name, Value: data.Value}, []string{"Name", "Value"}}, adminOnly())
}

func updateDirectoryUserVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUserVariable{Id: data.Id, Name: data.Name, Value: data.Value}, []string{"Name", "Value"}}, adminOnly())
}

func updateDirectoryUserCache(data *webStruct.MessageData) webStruct.UserResponse {
	cacheValue, err := strconv.ParseUint(data.Value, 10, 32)
	if err != nil {
		return invalidRequestResponse(data.Event, "wrong data")
	}
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUser{Id: data.Id, Cache: uint(cacheValue)}, []string{"Cache"}}, adminOnly())
}

func updateDirectoryUserCidr(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUser{Id: data.Id, Cidr: data.Value}, []string{"Cidr"}}, adminOnly())
}

func updateDirectoryUserNumberAlias(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUser{Id: data.Id, NumberAlias: data.Value}, []string{"NumberAlias"}}, adminOnly())
}

func importDirectoryXMLUser(data *webStruct.MessageData) webStruct.UserResponse {
	resp := ImportXMLDomainUser(data)
	if resp.Error != "" {
		return resp
	}
	return getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomainUser{}, adminOnly())
}

func deleteDirectoryUser(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomainUser{Id: data.Id}, adminOnly())
}

func updateDirectoryUserName(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUser{Id: data.Id, Name: data.Name}, []string{"Name"}}, adminOnly())
}

func switchDirectoryUser(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUser{Id: data.Id, Enabled: *data.Enabled}, []string{"Enabled"}}, adminOnly())
}

func switchDirectoryUserParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUserParameter{Id: data.Id, Enabled: *data.Enabled}, []string{"Enabled"}}, adminOnly())
}

func switchDirectoryUserVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUserVariable{Id: data.Id, Enabled: *data.Enabled}, []string{"Enabled"}}, adminOnly())
}

func getDirectoryGroups(data *webStruct.MessageData) webStruct.UserResponse {
	data.Id = cache.GetCurrentInstanceId()
	resp1 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomain{}, adminOnly())
	domains, ok := resp1.Data.(map[int64]interface{})
	if !ok {
		return notFoundResponse(data.Event, "domains not found")
	}
	var ids []int64
	for _, d := range domains {
		domain, ok := d.(altStruct.DirectoryDomain)
		if !ok || domain.Id == 0 {
			continue
		}
		ids = append(ids, domain.Id)
	}
	data.IntSlice = ids
	resp2 := getUserForConfig(data, getDirectoryByParents, &altStruct.DirectoryDomainGroup{}, adminOnly())
	return webStruct.UserResponse{MessageType: data.Event, Data: struct {
		S   interface{} `json:"domains"`
		Sch interface{} `json:"list"`
	}{S: resp1.Data, Sch: resp2.Data}}
}

func getDirectoryGroupUsers(data *webStruct.MessageData) webStruct.UserResponse {
	resp0 := getUserForConfig(data, getDirectoryById, &altStruct.DirectoryDomainGroup{}, adminOnly())
	group, ok := resp0.Data.(altStruct.DirectoryDomainGroup)
	if !ok || group.Id == 0 || group.Parent.Id == 0 {
		return notFoundResponse(data.Event, "group not found")
	}
	resp1 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomainGroupUser{}, adminOnly())
	data.Id = group.Parent.Id
	resp2 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomainUser{}, adminOnly())
	return webStruct.UserResponse{MessageType: data.Event, Data: struct {
		S   interface{} `json:"group_users"`
		Sch interface{} `json:"users"`
	}{S: resp1.Data, Sch: resp2.Data}}
}

func addDirectoryGroup(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, setConfig, &altStruct.DirectoryDomainGroup{Name: data.Name, Enabled: true, Parent: &altStruct.DirectoryDomain{Id: data.Id}}, adminOnly())
}

func deleteDirectoryGroup(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomainGroup{Id: data.Id}, adminOnly())
}

func updateDirectoryGroupName(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainGroup{Id: data.Id, Name: data.Name}, []string{"Name"}}, adminOnly())
}

func addDirectoryGroupUser(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, setConfig, &altStruct.DirectoryDomainGroupUser{UserId: &altStruct.DirectoryDomainUser{Id: data.IdInt}, Enabled: true, Parent: &altStruct.DirectoryDomainGroup{Id: data.Id}}, adminOnly())
}

func deleteDirectoryGroupUser(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomainGroupUser{Id: data.Id}, adminOnly())
}

func getDirectoryUserGateways(data *webStruct.MessageData) webStruct.UserResponse {
	data.Id = cache.GetCurrentInstanceId()
	resp1 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomain{}, adminOnly())
	data.Id = 0
	domains, ok := resp1.Data.(map[int64]interface{})
	if !ok {
		return notFoundResponse(data.Event, "domains not found")
	}
	for _, d := range domains {
		domain, ok := d.(altStruct.DirectoryDomain)
		if !ok || domain.Id == 0 {
			continue
		}
		data.Id = domain.Id
		break
	}
	resp2 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomainUser{}, adminOnly())
	users, ok := resp2.Data.(map[int64]interface{})
	if !ok {
		return notFoundResponse(data.Event, "users not found")
	}
	var ids []int64
	for _, u := range users {
		user, ok := u.(altStruct.DirectoryDomainUser)
		if !ok || user.Id == 0 {
			continue
		}
		ids = append(ids, user.Id)
	}
	data.IntSlice = ids
	resp3 := getUserForConfig(data, getDirectoryByParents, &altStruct.DirectoryDomainUserGateway{}, adminOnly())
	return webStruct.UserResponse{MessageType: data.Event, Data: struct {
		S   interface{} `json:"domains"`
		Sch interface{} `json:"directory_users"`
		U   interface{} `json:"user_gateways"`
	}{S: resp1.Data, Sch: resp2.Data, U: resp3.Data}}
}

func getDirectoryUserGatewayDetails(data *webStruct.MessageData) webStruct.UserResponse {
	resp1 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomainUserGatewayParameter{}, adminOnly())
	resp2 := getUserForConfig(data, getDirectoryByParent, &altStruct.DirectoryDomainUserGatewayVariable{}, adminOnly())
	return webStruct.UserResponse{MessageType: data.Event, Data: struct {
		S   interface{} `json:"parameters"`
		Sch interface{} `json:"variables"`
	}{S: resp1.Data, Sch: resp2.Data}}
}

func addDirectoryUserGatewayParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, setConfig, &altStruct.DirectoryDomainUserGatewayParameter{Name: data.Name, Value: data.Value, Enabled: true, Parent: &altStruct.DirectoryDomainUserGateway{Id: data.Id}}, adminOnly())
}

func deleteDirectoryUserGatewayParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomainUserGatewayParameter{Id: data.Id}, adminOnly())
}

func updateDirectoryUserGatewayParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUserGatewayParameter{Id: data.Id, Name: data.Name, Value: data.Value}, []string{"Name", "Value"}}, adminOnly())
}

func switchDirectoryUserGatewayParameter(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUserGatewayParameter{Id: data.Id, Enabled: *data.Enabled}, []string{"Enabled"}}, adminOnly())
}

func addDirectoryUserGatewayVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, setConfig, &altStruct.DirectoryDomainUserGatewayVariable{Name: data.Name, Value: data.Value, Direction: data.Direction, Enabled: true, Parent: &altStruct.DirectoryDomainUserGateway{Id: data.Id}}, adminOnly())
}

func updateDirectoryUserGatewayVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUserGatewayVariable{Id: data.Id, Name: data.Name, Value: data.Value, Direction: data.Direction}, []string{"Name", "Value", "Direction"}}, adminOnly())
}

func switchDirectoryUserGatewayVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUserGatewayVariable{Id: data.Id, Enabled: *data.Enabled}, []string{"Enabled"}}, adminOnly())
}

func deleteDirectoryUserGatewayVariable(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomainUserGatewayVariable{Id: data.Id}, adminOnly())
}

func addDirectoryUserGateway(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, setConfig, &altStruct.DirectoryDomainUserGateway{Name: data.Name, Enabled: true, Parent: &altStruct.DirectoryDomainUser{Id: data.Id}}, adminOnly())
}

func deleteDirectoryUserGateway(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, delConfig, &altStruct.DirectoryDomainUserGateway{Id: data.Id}, adminOnly())
}

func updateDirectoryUserGatewayName(data *webStruct.MessageData) webStruct.UserResponse {
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.DirectoryDomainUserGateway{Id: data.Id, Name: data.Name}, []string{"Name"}}, adminOnly())
}

func registerCoreModuleEvents(r *handlerRegistry, overrides map[string]eventHandler) {
	mustRegisterAdmin(r, webStruct.GetModules, GetConfModules, overrides)
	mustRegisterAdmin(r, eventConfigAvailableModulesGet, getAvailableModules, overrides)
	mustRegisterAdmin(r, eventConfigModuleReload, reloadConfModules, overrides)
	mustRegisterAdmin(r, eventConfigModuleUnload, unloadConfModules, overrides)
	mustRegisterAdmin(r, eventConfigModuleLoad, loadConfModules, overrides)
	mustRegisterAdmin(r, eventConfigModuleSwitch, switchConfModules, overrides)
	mustRegisterAdmin(r, eventConfigModuleFromScratch, fromScratchConfModules, overrides)
	mustRegisterAdmin(r, eventConfigModuleImport, importConfModules, overrides)
	mustRegisterAdmin(r, eventConfigModulesImportAll, importConfAllModules, overrides)
	mustRegisterAdmin(r, eventConfigModuleTruncate, TruncateModuleConfig, overrides)
	mustRegisterAdmin(r, eventConfigModuleImportXML, ImportXMLModuleConfig, overrides)
	mustRegisterAdmin(r, eventConfigModuleAutoload, autoloadModule, overrides)
}

func autoloadModule(data *webStruct.MessageData) webStruct.UserResponse {
	res, err := intermediateDB.GetByIdFromDB(&altStruct.ConfigurationsList{Id: data.Id})
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if res == nil {
		return notFoundResponse(data.Event, "module not found")
	}
	module, ok := res.(altStruct.ConfigurationsList)
	if !ok {
		return notFoundResponse(data.Event, "module not found")
	}
	module.Module = mainStruct.GetModuleNameByConfName(module.Name)
	result, err := intermediateDB.GetByValue(&altStruct.ConfigPostLoadModule{Name: module.Module, Parent: getConfParent(altData.GetConfNameByStruct(&altStruct.ConfigPostLoadModule{}))}, map[string]bool{"Parent": true, "Name": true})
	if module.Module == "" {
		return notFoundResponse(data.Event, "module not found")
	}
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	if len(result) == 0 {
		return getUserForConfig(data, setConfig, &altStruct.ConfigPostLoadModule{Name: module.Module, Enabled: true, Parent: getConfParent(altData.GetConfNameByStruct(&altStruct.ConfigPostLoadModule{}))}, adminOnly())
	}
	postloadMod, ok := result[0].(altStruct.ConfigPostLoadModule)
	if !ok {
		return notFoundResponse(data.Event, "module not found")
	}
	return getUserForConfig(data, updateConfig, struct {
		S interface{}
		A []string
	}{&altStruct.ConfigPostLoadModule{Id: postloadMod.Id, Enabled: !postloadMod.Enabled}, []string{"Enabled"}}, adminOnly())
}

func registerCoreConversationEvents(r *handlerRegistry, overrides map[string]eventHandler) {
	mustRegister(r, eventGetConvPrivateMessages, registeredHandler(eventGetConvPrivateMessages, GetConversationPrivateMessages, overrides), adminOnly)
	mustRegister(r, eventGetConvPrivateCalls, registeredHandler(eventGetConvPrivateCalls, GetConversationPrivateCalls, overrides), adminOnly)
	mustRegister(r, eventGetConvRoomMessages, registeredHandler(eventGetConvRoomMessages, GetConversationRoomMessages, overrides), adminOnly)
	mustRegister(r, eventSendConvPrivateMessage, registeredHandler(eventSendConvPrivateMessage, SendConversationPrivateMessage, overrides), adminOnly)
	mustRegister(r, eventSendConvPrivateCall, registeredHandler(eventSendConvPrivateCall, SendConversationPrivateCall, overrides), adminOnly)
	mustRegister(r, eventSendConvRoomMessage, registeredHandler(eventSendConvRoomMessage, SendConversationRoomMessage, overrides), adminOnly)
}

func registerCoreDialplanEvents(r *handlerRegistry, overrides map[string]eventHandler) {
	mustRegister(r, eventSwitchDialplanNoProceed, registeredHandler(eventSwitchDialplanNoProceed, SwitchDialplanNoProceed, overrides), adminOnly)
	mustRegister(r, eventDialplanGetSettings, registeredHandler(eventDialplanGetSettings, DialplanGetSettings, overrides), adminOnly)
	mustRegister(r, eventDialplanGetContexts, registeredHandler(eventDialplanGetContexts, getDialplanContexts, overrides), adminOnly)
	mustRegister(r, eventDialplanGetApplications, registeredHandler(eventDialplanGetApplications, getDialplanApplications, overrides), adminOnly)
	mustRegister(r, eventDialplanImport, registeredHandler(eventDialplanImport, importDialplan, overrides), adminOnly)
	mustRegister(r, eventDialplanImportXML, registeredHandler(eventDialplanImportXML, importDialplanXML, overrides), adminOnly)
	mustRegister(r, eventDialplanGetExtensions, registeredHandler(eventDialplanGetExtensions, getDialplanExtensions, overrides), adminOnly)
	mustRegister(r, eventDialplanGetConditions, registeredHandler(eventDialplanGetConditions, getDialplanConditions, overrides), adminOnly)
	mustRegister(r, eventDialplanGetExtDetails, registeredHandler(eventDialplanGetExtDetails, getDialplanExtenDetails, overrides), adminOnly)
	mustRegister(r, eventDialplanMoveExtension, registeredHandler(eventDialplanMoveExtension, moveDialplanExtension, overrides), adminOnly)
	mustRegister(r, eventDialplanMoveCondition, registeredHandler(eventDialplanMoveCondition, moveDialplanCondition, overrides), adminOnly)
	mustRegister(r, eventDialplanMoveAction, registeredHandler(eventDialplanMoveAction, moveDialplanAction, overrides), adminOnly)
	mustRegister(r, eventDialplanMoveAntiaction, registeredHandler(eventDialplanMoveAntiaction, moveDialplanAntiAction, overrides), adminOnly)
	mustRegister(r, eventDialplanAddRegex, registeredHandler(eventDialplanAddRegex, addRegex, overrides), adminOnly)
	mustRegister(r, eventDialplanAddAction, registeredHandler(eventDialplanAddAction, addAction, overrides), adminOnly)
	mustRegister(r, eventDialplanAddAntiaction, registeredHandler(eventDialplanAddAntiaction, addAntiAction, overrides), adminOnly)
	mustRegister(r, eventDialplanDeleteRegex, registeredHandler(eventDialplanDeleteRegex, delRegex, overrides), adminOnly)
	mustRegister(r, eventDialplanDeleteAction, registeredHandler(eventDialplanDeleteAction, delAction, overrides), adminOnly)
	mustRegister(r, eventDialplanDeleteAntiaction, registeredHandler(eventDialplanDeleteAntiaction, delAntiAction, overrides), adminOnly)
	mustRegister(r, eventDialplanUpdateRegex, registeredHandler(eventDialplanUpdateRegex, updateRegex, overrides), adminOnly)
	mustRegister(r, eventDialplanUpdateAction, registeredHandler(eventDialplanUpdateAction, updateAction, overrides), adminOnly)
	mustRegister(r, eventDialplanUpdateAntiaction, registeredHandler(eventDialplanUpdateAntiaction, updateAntiAction, overrides), adminOnly)
	mustRegister(r, eventDialplanSwitchRegex, registeredHandler(eventDialplanSwitchRegex, switchRegex, overrides), adminOnly)
	mustRegister(r, eventDialplanSwitchAction, registeredHandler(eventDialplanSwitchAction, switchAction, overrides), adminOnly)
	mustRegister(r, eventDialplanSwitchAntiaction, registeredHandler(eventDialplanSwitchAntiaction, switchAntiAction, overrides), adminOnly)
	mustRegister(r, eventDialplanAddContext, registeredHandler(eventDialplanAddContext, addContext, overrides), adminOnly)
	mustRegister(r, eventDialplanAddExtension, registeredHandler(eventDialplanAddExtension, addExtension, overrides), adminOnly)
	mustRegister(r, eventDialplanAddCondition, registeredHandler(eventDialplanAddCondition, addCondition, overrides), adminOnly)
	mustRegister(r, eventDialplanRenameContext, registeredHandler(eventDialplanRenameContext, renameContext, overrides), adminOnly)
	mustRegister(r, eventDialplanRenameExtension, registeredHandler(eventDialplanRenameExtension, renameExtension, overrides), adminOnly)
	mustRegister(r, eventDialplanDeleteContext, registeredHandler(eventDialplanDeleteContext, deleteContext, overrides), adminOnly)
	mustRegister(r, eventDialplanDeleteExtension, registeredHandler(eventDialplanDeleteExtension, deleteExtension, overrides), adminOnly)
	mustRegister(r, eventDialplanSwitchExtContinue, registeredHandler(eventDialplanSwitchExtContinue, switchExtensionContinue, overrides), adminOnly)
	mustRegister(r, eventDialplanUpdateCondition, registeredHandler(eventDialplanUpdateCondition, updateCondition, overrides), adminOnly)
	mustRegister(r, eventDialplanSwitchCondition, registeredHandler(eventDialplanSwitchCondition, switchCondition, overrides), adminOnly)
	mustRegister(r, eventDialplanDeleteCondition, registeredHandler(eventDialplanDeleteCondition, deleteCondition, overrides), adminOnly)
}

func registerCoreAuthTokenEvents(r *handlerRegistry, overrides map[string]eventHandler) {
	mustRegister(r, eventRelogin, registeredHandler(eventRelogin, checkRelogin, overrides), onlyAdminManagerAndUserGroup)
	mustRegister(r, eventLogOut, registeredHandler(eventLogOut, loginOut, overrides), onlyAdminManagerAndUserGroup)
	mustRegister(r, "AddUserToken", registeredHandler("AddUserToken", createAPIToken, overrides), adminOnly)
	mustRegister(r, "GetUserTokens", registeredHandler("GetUserTokens", GetUserTokens, overrides), adminOnly)
	mustRegister(r, "UserGetOwnTokens", registeredHandler("UserGetOwnTokens", UserGetOwnTokens, overrides), onlyAdminManagerAndUserGroup)
	mustRegister(r, "RemoveUserToken", registeredHandler("RemoveUserToken", RemoveUserToken, overrides), onlyAdminManagerAndUserGroup)
}

func registerCoreDebugEvents(r *handlerRegistry, overrides map[string]eventHandler) {
	mustRegisterAdmin(r, eventDialplanTraceStart, startDialplanTrace, overrides)
	mustRegisterAdmin(r, eventDialplanTraceGet, getDialplanTrace, overrides)
	mustRegisterAdmin(r, eventDialplanTraceStop, stopDialplanTrace, overrides)
	mustRegister(r, webStruct.DialplanDebug, registeredHandler(webStruct.DialplanDebug, getDialplanDebug, overrides), adminOnly)
	mustRegister(r, webStruct.SubscribeHepPackages, registeredHandler(webStruct.SubscribeHepPackages, getDialplanDebug, overrides), adminOnly)
	mustRegister(r, eventSwitchDialplanDebug, registeredHandler(eventSwitchDialplanDebug, switchDialplanDebug, overrides), adminOnly)
}

func registerCoreSubscriptionEvents(r *handlerRegistry) {
	mustRegisterContext(r, eventSubscriptionList, func(data *webStruct.MessageData, ctx *webStruct.WsContext) webStruct.UserResponse {
		return r.subscribe(data, ctx, false)
	}, onlyAdminManagerAndUserGroup)
	mustRegisterContext(r, eventPersistentSubscription, func(data *webStruct.MessageData, ctx *webStruct.WsContext) webStruct.UserResponse {
		return r.subscribe(data, ctx, true)
	}, onlyAdminManagerAndUserGroup)
	mustRegisterContext(r, webStruct.Unsubscribe, unsubscribe, onlyAdminManagerAndUserGroup)
}

var coreEvents = buildCoreEvents(nil)

func mustRegisterContext(r *handlerRegistry, name string, handler contextEventHandler, groups accessGroups) {
	if err := r.RegisterWithContext(name, handler, groups); err != nil {
		panic(err)
	}
}

func normalizeRoute(route string) string {
	if route == "" || route[0] == '/' {
		return route
	}
	return "/" + route
}
