import {createSelector} from '@ngrx/store';
import {selectAuthState} from '../app.states';

export const selectIsAuthenticated = createSelector(selectAuthState, state => state.isAuthenticated);
export const selectAuthenticatedUser = createSelector(selectAuthState, state => state.user);
export const selectAuthToken = createSelector(selectAuthState, state => state.token);
export const selectAuthError = createSelector(selectAuthState, state => state.errorMessage);
export const selectLoginRetryUntil = createSelector(selectAuthState, state => state.loginRetryUntil);
