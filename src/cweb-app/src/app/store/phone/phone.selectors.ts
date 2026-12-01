import {createSelector} from '@ngrx/store';

import {selectPhoneState} from '../app.states';

export const selectPhoneIsRunning = createSelector(
  selectPhoneState,
  state => Boolean(state.phoneStatus?.isRunning),
);

export const selectPhoneUserName = createSelector(
  selectPhoneState,
  state => state.phoneCreds?.user_name ?? '',
);

export const selectPhoneCredentials = createSelector(selectPhoneState, state => state.phoneCreds);
export const selectPhoneStatus = createSelector(selectPhoneState, state => state.phoneStatus);
export const selectPhoneTimer = createSelector(selectPhoneState, state => state.timer);
export const selectPhoneCommand = createSelector(selectPhoneState, state => state.command);
export const selectPhoneError = createSelector(selectPhoneState, state => state.errorMessage);
export const selectPhoneLastActionName = createSelector(selectPhoneState, state => state.lastActionName);

export const selectPhoneViewModel = createSelector(
  selectPhoneCredentials,
  selectPhoneStatus,
  selectPhoneTimer,
  selectPhoneCommand,
  selectPhoneError,
  selectPhoneLastActionName,
  (phoneCreds, phoneStatus, timer, command, errorMessage, lastActionName) => ({
    phoneCreds,
    phoneStatus,
    timer,
    command,
    errorMessage,
    lastActionName,
  }),
);
