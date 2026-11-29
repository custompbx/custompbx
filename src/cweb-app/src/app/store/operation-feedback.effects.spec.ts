import {hasOperationError, isConfirmedOperation, isFailedOperation, operationMessage} from './operation-feedback.effects';
import {operationKindFromType, withOperationFeedback} from '../services/operation-feedback';
import {StoreSendFSCLICommand} from './fscli/fscli.actions';
import {ConfigActionTypes as SofiaActionTypes} from './config/sofia/config.actions.sofia';
import {SettingsActionTypes, UpdateSettings} from './settings/settings.actions';
import {StoreSwitchDialplanStatic} from './dialplan/dialplan.actions';

describe('operation feedback', () => {
  it('recognizes confirmed bracketed Dialplan mutations', () => {
    expect(isConfirmedOperation({
      type: '[Dialplan]{Store}[Add] Condition',
      payload: {response: {condition: {id: 1}}}
    })).toBeTrue();
  });

  it('recognizes token removal confirmations', () => {
    expect(isConfirmedOperation({
      type: 'StoreRemoveUserToken',
      payload: {response: {id: 3}}
    })).toBeTrue();
    expect(operationMessage('StoreRemoveUserToken')).toBe('feedback.itemRemoved');
  });

  it('recognizes legacy persisted delete action names', () => {
    expect(isConfirmedOperation({
      type: 'StoreDelGlobalVariable',
      payload: {response: {id: 4}}
    })).toBeTrue();
  });

  it('ignores local draft actions and reset actions', () => {
    expect(isConfirmedOperation({
      type: '[Dialplan]{Store}[Add] Delete new action',
      payload: {index: 0}
    })).toBeFalse();
    expect(isConfirmedOperation({
      type: 'StoreResetItem',
      payload: {response: {}}
    })).toBeFalse();
  });

  it('ignores failed server confirmations', () => {
    const response = {error: 'unable to save'};
    expect(hasOperationError(response)).toBeTrue();
    expect(isConfirmedOperation({
      type: '[Dialplan]{Store}[Update] Condition',
      payload: {response}
    })).toBeFalse();
  });

  it('does not treat entity names containing Switch as mutations', () => {
    expect(isConfirmedOperation({
      type: 'StoreGetPostSwitch',
      payload: {response: {settings: {}}}
    })).toBeFalse();
    expect(isConfirmedOperation({
      type: '[Config][Store][Get] Post switch',
      payload: {response: {settings: {}}}
    })).toBeFalse();
  });

  it('parses only explicit operation opcodes', () => {
    expect(operationKindFromType('[Config][Store][Get] Post switch')).toBeNull();
    expect(operationKindFromType('[Dialplan][Switch][Store] Parameter')).toBe('switch');
    expect(operationKindFromType('StoreSwitchPostSwitchParameter')).toBe('switch');
    expect(operationKindFromType('StoreGetPostSwitch')).toBeNull();
  });

  it('recognizes confirmation for every Sofia update operation', () => {
    const updates = Object.values(SofiaActionTypes).filter(type => type.startsWith('[Config] Store_update_'));
    expect(updates.length).toBeGreaterThan(0);
    for (const type of updates) {
      expect(operationMessage(type)).toBe('feedback.changesSaved');
      expect(isConfirmedOperation({type, payload: {response: {data: {id: 1}}}})).toBeTrue();
      expect(isConfirmedOperation({type, payload: {response: {error: 'rejected'}}})).toBeFalse();
    }
    expect(operationKindFromType(SofiaActionTypes.GET_SOFIA_GLOBAL_SETTINGS)).toBeNull();
    expect(operationKindFromType(SofiaActionTypes.STORE_GET_SOFIA_GLOBAL_SETTINGS)).toBeNull();
    expect(operationKindFromType(SofiaActionTypes.STORE_DROP_NEW_SOFIA_GLOBAL_SETTING)).toBeNull();
  });

  it('recognizes the settings write and suppresses feedback for settings reads', () => {
    const action = new UpdateSettings({response: {settings: {}}});
    expect(isConfirmedOperation({...action, operationFeedback: false})).toBeFalse();
    expect(isConfirmedOperation(withOperationFeedback(action, SettingsActionTypes.SET_SETTINGS))).toBeTrue();
    expect(operationKindFromType(SettingsActionTypes.SET_SETTINGS)).toBe('save');
    expect(isConfirmedOperation(new StoreSwitchDialplanStatic({response: {data: true}}))).toBeTrue();
  });

  it('requires a server confirmation even when the action name is a known write', () => {
    const type = SofiaActionTypes.STORE_UPDATE_SOFIA_PROFILE_PARAM;
    expect(isConfirmedOperation({type, payload: {response: null}})).toBeFalse();
    expect(isConfirmedOperation({type, payload: {response: {}}, operationFailed: true})).toBeFalse();
  });

  it('uses request metadata for ambiguous completion action names', () => {
    const action = withOperationFeedback({
      type: 'StoreAclList',
      payload: {response: {id: 1}},
    }, 'AddAclList');

    expect(action.operationFeedback).toEqual({kind: 'add', sourceType: 'AddAclList'});
    expect(isConfirmedOperation(action)).toBeTrue();
  });

  it('recognizes one terminal failure with operation metadata', () => {
    expect(isFailedOperation({
      type: 'StoreGotAclError',
      operationFeedback: {kind: 'add', sourceType: 'AddAclList'},
      operationFailed: true,
      operationError: 'offline',
    })).toBeTrue();
  });

  it('does not show success feedback for FS_CLI command responses', () => {
    expect(isConfirmedOperation(new StoreSendFSCLICommand({response: {response: '+OK'}}))).toBeFalse();
  });
});
