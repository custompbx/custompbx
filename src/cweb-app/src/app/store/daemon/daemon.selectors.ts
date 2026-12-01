import {createSelector} from '@ngrx/store';
import {selectDaemonState} from '../app.states';

export const selectEslConnection = createSelector(selectDaemonState, state => state.eslConnection);
export const selectDatabaseConnection = createSelector(selectDaemonState, state => state.dbConnection);
export const selectDaemonTokenFailed = createSelector(selectDaemonState, state => state.tokenFailed);
export const selectDaemonError = createSelector(selectDaemonState, state => state.errorMessage);
