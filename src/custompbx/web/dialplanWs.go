package web

import (
	"custompbx/db"
	"custompbx/fsesl"
	"custompbx/mainStruct"
	"custompbx/pbxcache"
	"custompbx/webStruct"
	"custompbx/xmlStruct"
	"errors"
	"log"
)

func importDialplan(data *webStruct.MessageData) webStruct.UserResponse {
	fsesl.GetXMLDialplan()

	return successResponse(data.Event)
}

func getDialplanApplications(data *webStruct.MessageData) webStruct.UserResponse {
	applications, err := fsesl.GetDialplanApplications()
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	return dataResponse(data.Event, applications)
}

func importDialplanXML(data *webStruct.MessageData) webStruct.UserResponse {
	input, err := xmlStruct.ParseDialplanImport(data.File)
	if err != nil {
		return invalidRequestResponse(data.Event, err.Error())
	}
	if len(input.Extensions) > 0 && data.Id <= 0 {
		return invalidRequestResponse(data.Event, "select a target context for extensions")
	}
	if len(input.Contexts) > 0 && data.Id != 0 {
		return invalidRequestResponse(data.Event, "named contexts must use their XML names")
	}
	switch err := pbxcache.ImportDialplanXML(data.Id, input); {
	case err == nil:
		result := successResponse(data.Event)
		count := len(input.Extensions)
		for _, context := range input.Contexts {
			count += len(context.Extension)
		}
		result.Total = &count
		contexts, _ := pbxcache.GetContexts()
		result.DialplanContexts = &contexts
		return result
	case errors.Is(err, db.ErrDialplanImportTarget):
		return notFoundResponse(data.Event, err.Error())
	case errors.Is(err, db.ErrDialplanImportConflict):
		return codedErrorResponse(data.Event, errorCodeConflict, err.Error(), false)
	default:
		log.Printf("dialplan XML import failed: %v", err)
		return operationFailedResponse(data.Event, "could not save dialplan XML")
	}
}

func SwitchDialplanNoProceed(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Enabled == nil {
		return invalidRequestResponse(data.Event, "wrong data")
	}
	if !pbxcache.SwitchDialplanNoProceed(*data.Enabled) {
		return operationFailedResponse(data.Event, "can't update")
	}

	return webStruct.UserResponse{MessageType: data.Event, DialplanSettings: pbxcache.GetDialplan()}
}

func DialplanGetSettings(data *webStruct.MessageData) webStruct.UserResponse {
	items := pbxcache.GetDialplan()
	if items == nil {
		return successResponse(data.Event)
	}

	return webStruct.UserResponse{DialplanSettings: items, MessageType: data.Event}
}

func getDialplanContexts(data *webStruct.MessageData) webStruct.UserResponse {
	items, exists := pbxcache.GetContexts()
	if !exists {
		return webStruct.UserResponse{Exists: &exists, MessageType: data.Event}
	}

	return webStruct.UserResponse{DialplanContexts: &items, MessageType: data.Event}
}

func getDialplanExtensions(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	context := pbxcache.GetContext(data.Id)
	if context == nil {
		return notFoundResponse(data.Event, "context not found")
	}

	extensions := context.Extensions.Props()

	return webStruct.UserResponse{MessageType: data.Event, DialplanExtensions: &extensions, Id: &context.Id}
}

func getDialplanConditions(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	extension := pbxcache.GetExtension(data.Id)
	if extension == nil {
		return notFoundResponse(data.Event, "extension not found")
	}

	conditions := extension.Conditions.Props()
	item := map[int64]*[]*mainStruct.Condition{extension.Id: &conditions}

	return webStruct.UserResponse{MessageType: data.Event, DialplanConditions: &item, Id: &extension.Context.Id}
}

func getDialplanExtenDetails(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	condition := pbxcache.GetCondition(data.Id)
	if condition == nil {
		return notFoundResponse(data.Event, "condition not found")
	}

	actions := condition.Actions.Props()
	antiActions := condition.AntiActions.Props()
	regexes := condition.Regexes.Props()
	dialplanActions := webStruct.DialplanDetails{DialplanActions: &actions, DialplanAntiActions: &antiActions, DialplanRegexes: &regexes}
	item := map[int64]*webStruct.DialplanDetails{condition.Id: &dialplanActions}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &condition.Extension.Context.Id, AffectedId: &condition.Extension.Id}
}

func moveDialplanExtension(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.CurrentIndex == 0 || data.PreviousIndex == 0 {
		return invalidRequestResponse(data.Event, "wrong position")
	}

	extension := pbxcache.GetExtension(data.Id)
	if extension == nil || extension.Position != data.PreviousIndex {
		return notFoundResponse(data.Event, "extension not found")
	}

	err := pbxcache.MoveContextExtension(extension, data.CurrentIndex)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	extensions := extension.Context.Extensions.Props()

	return webStruct.UserResponse{MessageType: data.Event, DialplanExtensions: &extensions, Id: &extension.Context.Id}
}

func moveDialplanCondition(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.CurrentIndex == 0 || data.PreviousIndex == 0 {
		return invalidRequestResponse(data.Event, "wrong position")
	}

	condition := pbxcache.GetCondition(data.Id)
	if condition == nil || condition.Position != data.PreviousIndex {
		return notFoundResponse(data.Event, "condition not found")
	}

	err := pbxcache.MoveContextCondition(condition, data.CurrentIndex)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	conditions := condition.Extension.Conditions.Props()
	item := map[int64]*[]*mainStruct.Condition{condition.Extension.Id: &conditions}

	return webStruct.UserResponse{MessageType: data.Event, DialplanConditions: &item, Id: &condition.Extension.Context.Id}
}

func moveDialplanAction(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.CurrentIndex == 0 || data.PreviousIndex == 0 {
		return invalidRequestResponse(data.Event, "wrong position")
	}

	action := pbxcache.GetAction(data.Id)
	if action == nil || action.Position != data.PreviousIndex {
		return notFoundResponse(data.Event, "action not found")
	}

	err := pbxcache.MoveContextAction(action, data.CurrentIndex)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	actions := action.Condition.Actions.Props()
	item := map[int64]*webStruct.DialplanDetails{action.Condition.Id: {DialplanActions: &actions}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &action.Condition.Extension.Context.Id, AffectedId: &action.Condition.Extension.Id}
}

func moveDialplanAntiAction(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.CurrentIndex == 0 || data.PreviousIndex == 0 {
		return invalidRequestResponse(data.Event, "wrong position")
	}

	antiAction := pbxcache.GetAntiAction(data.Id)
	if antiAction == nil || antiAction.Position != data.PreviousIndex {
		return notFoundResponse(data.Event, "antiAction not found")
	}

	err := pbxcache.MoveContextAntiAction(antiAction, data.CurrentIndex)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	antiActions := antiAction.Condition.AntiActions.Props()
	item := map[int64]*webStruct.DialplanDetails{antiAction.Condition.Id: {DialplanAntiActions: &antiActions}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &antiAction.Condition.Extension.Context.Id, AffectedId: &antiAction.Condition.Extension.Id}
}

func addRegex(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.Regex.Id != 0 || data.Regex.Field == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	condition := pbxcache.GetCondition(data.Id)
	if condition == nil {
		return notFoundResponse(data.Event, "condition not found")
	}

	regex, err := pbxcache.SetConditionRegex(condition, data.Regex.Field, data.Regex.Expression)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	regexes := regex.Condition.Regexes.Props()
	item := map[int64]*webStruct.DialplanDetails{regex.Condition.Id: {DialplanRegexes: &regexes}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &regex.Condition.Extension.Context.Id, AffectedId: &regex.Condition.Extension.Id}
}

func addAction(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.Action.Id != 0 || data.Action.Application == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	condition := pbxcache.GetCondition(data.Id)
	if condition == nil {
		return notFoundResponse(data.Event, "condition not found")
	}

	action, err := pbxcache.SetConditionAction(condition, data.Action.Application, data.Action.Data, data.Action.Inline)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	actions := action.Condition.Actions.Props()
	item := map[int64]*webStruct.DialplanDetails{action.Condition.Id: {DialplanActions: &actions}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &action.Condition.Extension.Context.Id, AffectedId: &action.Condition.Extension.Id}
}

func addAntiAction(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.AntiAction.Id != 0 || data.AntiAction.Application == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	condition := pbxcache.GetCondition(data.Id)
	if condition == nil {
		return notFoundResponse(data.Event, "condition not found")
	}

	antiAction, err := pbxcache.SetConditionAntiAction(condition, data.AntiAction.Application, data.AntiAction.Data)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	antiActions := antiAction.Condition.AntiActions.Props()
	item := map[int64]*webStruct.DialplanDetails{antiAction.Condition.Id: {DialplanAntiActions: &antiActions}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &antiAction.Condition.Extension.Context.Id, AffectedId: &antiAction.Condition.Extension.Id}
}

func delRegex(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Regex.Id == 0 {
		return invalidRequestResponse(data.Event, "regex not found")
	}

	regex := pbxcache.GetRegex(data.Regex.Id)
	if regex == nil {
		return notFoundResponse(data.Event, "regex not found")
	}

	res := pbxcache.DelContextRegex(regex)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't delete")
	}

	regexes := regex.Condition.Regexes.Props()
	item := map[int64]*webStruct.DialplanDetails{regex.Condition.Id: {DialplanRegexes: &regexes}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &regex.Condition.Extension.Context.Id, AffectedId: &regex.Condition.Extension.Id}
}

func delAction(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Action.Id == 0 {
		return invalidRequestResponse(data.Event, "action not found")
	}

	action := pbxcache.GetAction(data.Action.Id)
	if action == nil {
		return notFoundResponse(data.Event, "action not found")
	}

	res := pbxcache.DelContextAction(action)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't delete")
	}

	actions := action.Condition.Actions.Props()
	item := map[int64]*webStruct.DialplanDetails{action.Condition.Id: {DialplanActions: &actions}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &action.Condition.Extension.Context.Id, AffectedId: &action.Condition.Extension.Id}
}

func delAntiAction(data *webStruct.MessageData) webStruct.UserResponse {
	if data.AntiAction.Id == 0 {
		return invalidRequestResponse(data.Event, "action not found")
	}

	antiAction := pbxcache.GetAntiAction(data.AntiAction.Id)
	if antiAction == nil {
		return notFoundResponse(data.Event, "antiAction not found")
	}

	res := pbxcache.DelContextAntiAction(antiAction)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't delete")
	}

	antiActions := antiAction.Condition.AntiActions.Props()
	item := map[int64]*webStruct.DialplanDetails{antiAction.Condition.Id: {DialplanAntiActions: &antiActions}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &antiAction.Condition.Extension.Context.Id, AffectedId: &antiAction.Condition.Extension.Id}
}

func updateRegex(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Regex.Id == 0 {
		return invalidRequestResponse(data.Event, "regex not found")
	}

	regex := pbxcache.GetRegex(data.Regex.Id)
	if regex == nil {
		return notFoundResponse(data.Event, "regex not found")
	}

	res := pbxcache.UpdateContextRegex(regex, data.Regex.Field, data.Regex.Expression)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't update")
	}

	regexes := regex.Condition.Regexes.Props()
	item := map[int64]*webStruct.DialplanDetails{regex.Condition.Id: {DialplanRegexes: &regexes}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &regex.Condition.Extension.Context.Id, AffectedId: &regex.Condition.Extension.Id}
}

func updateAction(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Action.Id == 0 {
		return invalidRequestResponse(data.Event, "action not found")
	}

	action := pbxcache.GetAction(data.Action.Id)
	if action == nil {
		return notFoundResponse(data.Event, "action not found")
	}

	res := pbxcache.UpdateContextAction(action, data.Action.Application, data.Action.Data, data.Action.Inline)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't update")
	}

	actions := action.Condition.Actions.Props()
	item := map[int64]*webStruct.DialplanDetails{action.Condition.Id: {DialplanActions: &actions}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &action.Condition.Extension.Context.Id, AffectedId: &action.Condition.Extension.Id}
}

func updateAntiAction(data *webStruct.MessageData) webStruct.UserResponse {
	if data.AntiAction.Id == 0 {
		return invalidRequestResponse(data.Event, "antiAction not found")
	}

	antiAction := pbxcache.GetAntiAction(data.AntiAction.Id)
	if antiAction == nil {
		return notFoundResponse(data.Event, "antiAction not found")
	}

	res := pbxcache.UpdateContextAntiAction(antiAction, data.AntiAction.Application, data.AntiAction.Data)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't update")
	}

	antiActions := antiAction.Condition.AntiActions.Props()
	item := map[int64]*webStruct.DialplanDetails{antiAction.Condition.Id: {DialplanAntiActions: &antiActions}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &antiAction.Condition.Extension.Context.Id, AffectedId: &antiAction.Condition.Extension.Id}
}

func switchRegex(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Regex.Id == 0 {
		return invalidRequestResponse(data.Event, "regex not found")
	}

	regex := pbxcache.GetRegex(data.Regex.Id)
	if regex == nil {
		return notFoundResponse(data.Event, "regex not found")
	}

	res := pbxcache.SwitchContextRegex(regex, data.Regex.Enabled)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't update")
	}

	regexes := regex.Condition.Regexes.Props()
	item := map[int64]*webStruct.DialplanDetails{regex.Condition.Id: {DialplanRegexes: &regexes}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &regex.Condition.Extension.Context.Id, AffectedId: &regex.Condition.Extension.Id}
}

func switchAction(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Action.Id == 0 {
		return invalidRequestResponse(data.Event, "action not found")
	}

	action := pbxcache.GetAction(data.Action.Id)
	if action == nil {
		return notFoundResponse(data.Event, "action not found")
	}

	res := pbxcache.SwitchContextAction(action, data.Action.Enabled)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't update")
	}

	actions := action.Condition.Actions.Props()
	item := map[int64]*webStruct.DialplanDetails{action.Condition.Id: {DialplanActions: &actions}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &action.Condition.Extension.Context.Id, AffectedId: &action.Condition.Extension.Id}
}

func switchAntiAction(data *webStruct.MessageData) webStruct.UserResponse {
	if data.AntiAction.Id == 0 {
		return invalidRequestResponse(data.Event, "antiAction not found")
	}

	antiAction := pbxcache.GetAntiAction(data.AntiAction.Id)
	if antiAction == nil {
		return notFoundResponse(data.Event, "antiAction not found")
	}

	res := pbxcache.SwitchContextAntiAction(antiAction, data.AntiAction.Enabled)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't update")
	}

	antiActions := antiAction.Condition.AntiActions.Props()
	item := map[int64]*webStruct.DialplanDetails{antiAction.Condition.Id: {DialplanAntiActions: &antiActions}}

	return webStruct.UserResponse{MessageType: data.Event, DialplanDetails: &item, Id: &antiAction.Condition.Extension.Context.Id, AffectedId: &antiAction.Condition.Extension.Id}
}

func addContext(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Name == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	res, err := pbxcache.SetContext(data.Name)
	if err != nil {
		return addNamedItemErrorResponse(data.Event, err)
	}
	items := make(map[int64]*mainStruct.Context)
	items[res.Id] = res

	return webStruct.UserResponse{DialplanContexts: &items, MessageType: data.Event}
}

func addExtension(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.Name == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	context := pbxcache.GetContext(data.Id)
	if context == nil {
		return notFoundResponse(data.Event, "context not found")
	}

	res, err := pbxcache.SetContextExtension(context, data.Name, "")
	if err != nil {
		return addNamedItemErrorResponse(data.Event, err)
	}
	items := []*mainStruct.Extension{res}

	return webStruct.UserResponse{DialplanExtensions: &items, Id: &context.Id, MessageType: data.Event}
}

func addCondition(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	extension := pbxcache.GetExtension(data.Id)
	if extension == nil {
		return notFoundResponse(data.Event, "extension not found")
	}

	condition, err := pbxcache.SetExtensionCondition(extension, "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "")
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	conditions := []*mainStruct.Condition{condition}
	item := map[int64]*[]*mainStruct.Condition{condition.Extension.Id: &conditions}

	return webStruct.UserResponse{MessageType: data.Event, DialplanConditions: &item, Id: &condition.Extension.Context.Id}
}

func renameContext(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.Name == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	context := pbxcache.GetContext(data.Id)
	if context == nil {
		return notFoundResponse(data.Event, "context not found")
	}

	res, err := pbxcache.RenameContext(context, data.Name)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	items := make(map[int64]*mainStruct.Context)
	items[res.Id] = res

	return webStruct.UserResponse{DialplanContexts: &items, MessageType: data.Event}
}

func renameExtension(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	if data.Name == "" {
		return invalidRequestResponse(data.Event, "empty data")
	}

	extension := pbxcache.GetExtension(data.Id)
	if extension == nil {
		return notFoundResponse(data.Event, "extension not found")
	}

	res, err := pbxcache.RenameExtension(extension, data.Name)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}
	items := []*mainStruct.Extension{res}

	return webStruct.UserResponse{DialplanExtensions: &items, Id: &extension.Context.Id, MessageType: data.Event}
}

func deleteContext(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	context := pbxcache.GetContext(data.Id)
	if context == nil {
		return notFoundResponse(data.Event, "context not found")
	}

	err := pbxcache.DeleteContext(context)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{Id: &context.Id, MessageType: data.Event}
}

func deleteExtension(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	extension := pbxcache.GetExtension(data.Id)
	if extension == nil {
		return notFoundResponse(data.Event, "extension not found")
	}

	err := pbxcache.DeleteExtension(extension)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	return webStruct.UserResponse{AffectedId: &extension.Id, Id: &extension.Context.Id, MessageType: data.Event}
}

func switchExtensionContinue(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Id == 0 {
		return invalidRequestResponse(data.Event, "wrong id")
	}

	extension := pbxcache.GetExtension(data.Id)
	if extension == nil {
		return notFoundResponse(data.Event, "extension not found")
	}

	if data.Value != "" && data.Value != "true" {
		return invalidRequestResponse(data.Event, "wrong value")
	}

	err := pbxcache.SwitchExtensionContinue(extension, data.Value)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	items := []*mainStruct.Extension{extension}

	return webStruct.UserResponse{DialplanExtensions: &items, Id: &extension.Context.Id, MessageType: data.Event}
}

func updateCondition(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Condition.Id == 0 {
		return invalidRequestResponse(data.Event, "condition not found")
	}

	condition := pbxcache.GetCondition(data.Condition.Id)
	if condition == nil {
		return notFoundResponse(data.Event, "condition not found")
	}

	err := pbxcache.UpdateExtensionCondition(
		condition,
		data.Condition.Break,
		data.Condition.Field,
		data.Condition.Expression,
		data.Condition.Hour,
		data.Condition.Mday,
		data.Condition.Mon,
		data.Condition.Mweek,
		data.Condition.Wday,
		data.Condition.DateTime,
		data.Condition.TimeOfDay,
		data.Condition.Year,
		data.Condition.Minute,
		data.Condition.Week,
		data.Condition.Yday,
		data.Condition.Minday,
		data.Condition.TzOffset,
		data.Condition.Dst,
		data.Condition.Regex,
	)
	if err != nil {
		return dependencyErrorResponse(data.Event, err)
	}

	conditions := []*mainStruct.Condition{condition}
	item := map[int64]*[]*mainStruct.Condition{condition.Extension.Id: &conditions}

	return webStruct.UserResponse{MessageType: data.Event, DialplanConditions: &item, Id: &condition.Extension.Context.Id}
}

func switchCondition(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Condition.Id == 0 {
		return invalidRequestResponse(data.Event, "condition not found")
	}

	condition := pbxcache.GetCondition(data.Condition.Id)
	if condition == nil {
		return notFoundResponse(data.Event, "condition not found")
	}

	res := pbxcache.SwitchContextCondition(condition, data.Condition.Enabled)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't update")
	}

	conditions := []*mainStruct.Condition{condition}
	item := map[int64]*[]*mainStruct.Condition{condition.Extension.Id: &conditions}

	return webStruct.UserResponse{MessageType: data.Event, DialplanConditions: &item, Id: &condition.Extension.Context.Id}
}

func deleteCondition(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Condition.Id == 0 {
		return invalidRequestResponse(data.Event, "condition not found")
	}

	condition := pbxcache.GetCondition(data.Condition.Id)
	if condition == nil {
		return notFoundResponse(data.Event, "condition not found")
	}

	res := pbxcache.DeleteContextCondition(condition)
	if res == 0 {
		return operationFailedResponse(data.Event, "can't delete")
	}

	conditions := []*mainStruct.Condition{condition}
	item := map[int64]*[]*mainStruct.Condition{condition.Extension.Id: &conditions}

	return webStruct.UserResponse{MessageType: data.Event, DialplanConditions: &item, Id: &condition.Extension.Context.Id}
}

func getDialplanDebug(data *webStruct.MessageData) webStruct.UserResponse {
	enabled := pbxcache.GetDialplanDebug()
	return webStruct.UserResponse{MessageType: data.Event, Enabled: &enabled}
}

func switchDialplanDebug(data *webStruct.MessageData) webStruct.UserResponse {
	if data.Enabled == nil {
		return invalidRequestResponse(data.Event, "wrong data")
	}
	enabled := pbxcache.SwitchDialplanDebug(*data.Enabled)
	return webStruct.UserResponse{MessageType: data.Event, Enabled: &enabled}
}
