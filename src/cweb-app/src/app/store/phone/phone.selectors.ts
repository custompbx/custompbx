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
