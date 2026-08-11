import {createSelector} from '@ngrx/store';
import {selectSettingsState} from '../app.states';
import {Isettings} from './settings.reducers';

export const selectSettingsData = createSelector(selectSettingsState, state => state.settingsData as Isettings);
export const selectWebUsers = createSelector(selectSettingsState, state => state.webUsers);
export const selectWebUsersTemplates = createSelector(selectSettingsState, state => state.webUsersTemplates);
export const selectWebUsersTemplateParameters = createSelector(selectSettingsState, state => state.webUsersTemplateParameters);
export const selectNewWebUsersTemplateParameters = createSelector(selectSettingsState, state => state.newWUTPs);
export const selectWebUsersTemplateVariables = createSelector(selectSettingsState, state => state.webUsersTemplateVariables);
export const selectNewWebUsersTemplateVariables = createSelector(selectSettingsState, state => state.newWUTVs);
export const selectWebGroups = createSelector(selectSettingsState, state => state.webGroups);
export const selectWssUris = createSelector(selectSettingsState, state => state.wssUris);
export const selectVertoWsUris = createSelector(selectSettingsState, state => state.vertoWsUris);
export const selectSettingsLoadCounter = createSelector(selectSettingsState, state => state.loadCounter);
export const selectSettingsError = createSelector(selectSettingsState, state => state.errorMessage);
