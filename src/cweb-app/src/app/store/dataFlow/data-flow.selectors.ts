import {createSelector} from '@ngrx/store';
import {selectDataFlowState} from '../app.states';

export const selectDashboardData = createSelector(selectDataFlowState, state => state.dashboardData);
export const selectDashboardLoadCounter = createSelector(selectDataFlowState, state => state.loadCounter);
export const selectDashboardError = createSelector(selectDataFlowState, state => state.errorMessage);
