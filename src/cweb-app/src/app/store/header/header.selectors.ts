import {createSelector} from '@ngrx/store';
import {selectHeader} from '../app.states';

export const selectHeaderPhoneStarted = createSelector(
  selectHeader,
  state => state.phone.started,
);

export const selectHeaderPhoneShown = createSelector(
  selectHeader,
  state => state.phone.shown,
);

export const selectHeaderPhoneHidden = createSelector(
  selectHeaderPhoneShown,
  shown => !shown,
);
