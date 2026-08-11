import {createSelector} from '@ngrx/store';

import {
  selectCDRState,
  selectFSCLIState,
  selectGlobalVariablesState,
  selectHEPState,
  selectInstancesState,
  selectLogsState,
} from './app.states';

export const selectCdrData = createSelector(selectCDRState, state => state.cdrData);
export const selectCdrSettings = createSelector(selectCDRState, state => state.settings);
export const selectCdrLoadCounter = createSelector(selectCDRState, state => state.loadCounter);
export const selectCdrError = createSelector(selectCDRState, state => state.errorMessage);

export const selectHepData = createSelector(selectHEPState, state => state.hepData);
export const selectHepDetails = createSelector(selectHEPState, state => state.hepDetails);
export const selectHepLoadCounter = createSelector(selectHEPState, state => state.loadCounter);
export const selectHepError = createSelector(selectHEPState, state => state.errorMessage);

export const selectLogsData = createSelector(selectLogsState, state => state.logsData);
export const selectLogsLoadCounter = createSelector(selectLogsState, state => state.loadCounter);
export const selectLogsError = createSelector(selectLogsState, state => state.errorMessage);

export const selectFsCliData = createSelector(selectFSCLIState, state => state.fsCliData);
export const selectFsCliLoadCounter = createSelector(selectFSCLIState, state => state.loadCounter);
export const selectFsCliError = createSelector(selectFSCLIState, state => state.errorMessage);

export const selectGlobalVariables = createSelector(
  selectGlobalVariablesState,
  state => state.globalVariables,
);
export const selectNewGlobalVariables = createSelector(
  selectGlobalVariablesState,
  state => state.newGlobalVariables,
);
export const selectGlobalVariablesLoadCounter = createSelector(
  selectGlobalVariablesState,
  state => state.loadCounter,
);
export const selectGlobalVariablesError = createSelector(
  selectGlobalVariablesState,
  state => state.errorMessage,
);

export const selectInstances = createSelector(selectInstancesState, state => state.instances);
export const selectCurrentInstanceId = createSelector(
  selectInstancesState,
  state => state.currentInstanceId,
);
export const selectInstancesLoadCounter = createSelector(
  selectInstancesState,
  state => state.loadCounter,
);
export const selectInstancesError = createSelector(
  selectInstancesState,
  state => state.errorMessage,
);
