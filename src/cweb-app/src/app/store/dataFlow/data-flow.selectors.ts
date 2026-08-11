import {createSelector} from '@ngrx/store';
import {selectDataFlowState} from '../app.states';

export const selectDashboardData = createSelector(selectDataFlowState, state => state.dashboardData);
export const selectDashboardError = createSelector(selectDataFlowState, state => state.errorMessage);
