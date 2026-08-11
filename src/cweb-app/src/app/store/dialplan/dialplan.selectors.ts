import {createSelector} from '@ngrx/store';
import {selectDialplanState} from '../app.states';

export const selectDialplanContexts = createSelector(selectDialplanState, state => state.contexts);
export const selectDialplanDebug = createSelector(selectDialplanState, state => state.debug);
export const selectStaticDialplan = createSelector(selectDialplanState, state => state.staticDialplan);
export const selectDialplanLoadCounter = createSelector(selectDialplanState, state => state.loadCounter);
export const selectDialplanError = createSelector(selectDialplanState, state => state.errorMessage);
