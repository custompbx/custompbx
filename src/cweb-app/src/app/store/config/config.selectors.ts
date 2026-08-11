import {createSelector} from '@ngrx/store';

import {selectConfigurationState} from '../app.states';
import {Icallcenter, Isofia} from './config.state.struct';

const EMPTY_CALLCENTER = {} as Icallcenter;
const EMPTY_SOFIA = {} as Isofia;

export const selectCallcenter = createSelector(
  selectConfigurationState,
  state => state.callcenter ?? EMPTY_CALLCENTER,
);

export const selectSofia = createSelector(
  selectConfigurationState,
  state => state.sofia ?? EMPTY_SOFIA,
);

export const selectConfigurationLoadCounter = createSelector(
  selectConfigurationState,
  state => state.loadCounter,
);

export const selectConfigurationError = createSelector(
  selectConfigurationState,
  state => state.errorMessage,
);

export const selectCallcenterError = createSelector(
  selectCallcenter,
  callcenter => callcenter.errorMessage ?? null,
);

export const selectSofiaError = createSelector(
  selectSofia,
  sofia => sofia.errorMessage ?? null,
);
