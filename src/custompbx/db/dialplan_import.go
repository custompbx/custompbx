package db

import (
	"custompbx/mainStruct"
	"custompbx/xmlStruct"
	"database/sql"
	"errors"
	"fmt"

	"github.com/lib/pq"
)

var ErrDialplanImportTarget = errors.New("target dialplan context not found")
var ErrDialplanImportConflict = errors.New("dialplan import conflict")

func ImportDialplanXML(instanceID, contextID int64, input xmlStruct.DialplanImport) ([]*mainStruct.Context, error) {
	if db == nil {
		return nil, errors.New("database unavailable")
	}
	tx, err := DataDB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var contexts []*mainStruct.Context
	if contextID != 0 {
		context, err := importContext(tx, instanceID, contextID, "", input.Extensions)
		if err != nil {
			return nil, err
		}
		contexts = append(contexts, context)
	} else {
		for _, source := range input.Contexts {
			context, err := importContext(tx, instanceID, 0, source.Attrname, source.Extension)
			if err != nil {
				return nil, err
			}
			contexts = append(contexts, context)
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return contexts, nil
}

func importContext(tx *sql.Tx, instanceID, id int64, name string, extensions []*xmlStruct.Extension) (*mainStruct.Context, error) {
	context := &mainStruct.Context{Extensions: mainStruct.NewExtensions()}
	var row *sql.Row
	if id != 0 {
		row = tx.QueryRow(`SELECT id, name, enabled FROM dialplan_contexts
			WHERE id = $1 AND instance_id = $2 FOR UPDATE`, id, instanceID)
	} else {
		if _, err := tx.Exec(`INSERT INTO dialplan_contexts(name, instance_id) VALUES ($1, $2)
			ON CONFLICT (name, instance_id) DO NOTHING`, name, instanceID); err != nil {
			return nil, err
		}
		row = tx.QueryRow(`SELECT id, name, enabled FROM dialplan_contexts
			WHERE name = $1 AND instance_id = $2 FOR UPDATE`, name, instanceID)
	}
	if err := row.Scan(&context.Id, &context.Name, &context.Enabled); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrDialplanImportTarget
		}
		return nil, err
	}
	for _, source := range extensions {
		extensionID, position, err := insertContextExtension(tx, context.Id, source.Attrname, source.Attrcontinue)
		if err != nil {
			var constraint *pq.Error
			if errors.As(err, &constraint) && constraint.Code == "23505" {
				return nil, fmt.Errorf("%w: cannot add extension %q to context %q; check for a duplicate or concurrent change",
					ErrDialplanImportConflict, source.Attrname, context.Name)
			}
			return nil, err
		}
		extension := &mainStruct.Extension{
			Id: extensionID, Position: position, Context: context, Name: source.Attrname,
			Continue: source.Attrcontinue, Conditions: mainStruct.NewConditions(), Enabled: true,
		}
		for _, item := range source.Condition {
			if err := importCondition(tx, extension, item); err != nil {
				return nil, err
			}
		}
		context.Extensions.Set(extension)
	}
	return context, nil
}

func importCondition(tx *sql.Tx, extension *mainStruct.Extension, source *xmlStruct.Condition) error {
	condition := &mainStruct.Condition{
		Break: source.Attrbreak, Field: source.Attrfield, Expression: source.Attrexpression,
		Hour: source.Attrhour, Mday: source.Attrmday, Mon: source.Attrmon, Mweek: source.Attrmweek, Wday: source.Attrwday,
		DateTime: source.DateTime, TimeOfDay: source.TimeOfDay, Year: source.Year, Minute: source.Minute,
		Week: source.Week, Yday: source.Yday, Minday: source.Minday, TzOffset: source.TzOffset, Dst: source.Dst,
		Regex: source.Attrregex, Regexes: mainStruct.NewRegexes(), Actions: mainStruct.NewActions(),
		AntiActions: mainStruct.NewAntiActions(), Extension: extension, Enabled: true,
	}
	id, position, err := insertExtensionCondition(tx, extension.Id, condition)
	if err != nil {
		return err
	}
	condition.Id, condition.Position = id, position
	for _, rule := range source.Regex {
		ruleID, err := insertConditionRegex(tx, id, rule.Attrfield, rule.Attrexpression)
		if err != nil {
			return err
		}
		condition.Regexes.Set(&mainStruct.Regex{
			Id: ruleID, Field: rule.Attrfield, Expression: rule.Attrexpression, Condition: condition, Enabled: true,
		})
	}
	for _, sourceAction := range source.Action {
		inline := sourceAction.Attrinline == "true"
		actionID, actionPosition, err := insertConditionAction(tx, id, sourceAction.Attrapplication, sourceAction.Attrdata, inline)
		if err != nil {
			return err
		}
		condition.Actions.Set(&mainStruct.Action{
			Id: actionID, Position: actionPosition, Application: sourceAction.Attrapplication,
			Data: sourceAction.Attrdata, Inline: inline, Condition: condition, Enabled: true,
		})
	}
	for _, sourceAction := range source.AntiAction {
		actionID, actionPosition, err := insertConditionAntiAction(tx, id, sourceAction.Attrapplication, sourceAction.Attrdata)
		if err != nil {
			return err
		}
		condition.AntiActions.Set(&mainStruct.AntiAction{
			Id: actionID, Position: actionPosition, Application: sourceAction.Attrapplication,
			Data: sourceAction.Attrdata, Condition: condition, Enabled: true,
		})
	}
	extension.Conditions.Set(condition)
	return nil
}
