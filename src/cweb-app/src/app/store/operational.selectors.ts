import {createSelector} from '@ngrx/store';

import {
  selectCDRState,
  selectFSCLIState,
  selectGlobalVariablesState,
  selectInstancesState,
} from './app.states';

export const selectCdrSettings = createSelector(selectCDRState, state => state.settings);

export const selectFsCliData = createSelector(selectFSCLIState, state => state.fsCliData);
export const selectFsCliError = createSelector(selectFSCLIState, state => state.errorMessage);

export const selectGlobalVariables = createSelector(
  selectGlobalVariablesState,
  state => state.globalVariables,
);
export const selectNewGlobalVariables = createSelector(
  selectGlobalVariablesState,
  state => state.newGlobalVariables,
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
export const selectInstancesError = createSelector(
  selectInstancesState,
  state => state.errorMessage,
);
export const selectPeerInstanceIds = createSelector(
  selectInstancesState,
  state => state.peerInstanceIds,
);
