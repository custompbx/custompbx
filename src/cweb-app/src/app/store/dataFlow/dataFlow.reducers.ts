import {All, DataFlowActionTypes} from './dataFlow.actions';
import {mergeEntityList, reconcileValue} from '../entity-state';

export interface State {
  dashboardData: Idashboard;
  loadCounter: number;
  errorMessage: string | null;
}

export interface Idashboard {
  timestamp: string;
  hostname: string;
  os: string;
  platform: string;
  cpu_model: string;
  cpu_frequency: number;
  dynamic_metrics: IdynamicMetrics;
  domain_sip_regs: { [domain: string]: number };
  domain_verto_regs: { [domain: string]: number };
  sofia_profiles: Array<Iprofile>;
  sofia_gateways: Array<Igateway>;
}

export interface Iprofiles {
  [index: number]: Iprofile;
}

export interface Iprofile {
  enabled: boolean;
  id: number;
  name: string;
  started: boolean;
  state: string;
  uri: string;
}

export interface Igateways {
  [index: number]: Igateway;
}

export interface Igateway {
  enabled: boolean;
  id: number;
  name: string;
  started: boolean;
  state: string;
}

export interface IdynamicMetrics {
  total_memory: number;
  free_memory: number;
  percentage_used_memory: number;
  total_disc_space: number;
  free_disk_space: number;
  percentage_disk_usage: number;
  core_utilization: Array<number>;
}

export const initialState: State = {
  dashboardData: <Idashboard>{},
  loadCounter: 0,
  errorMessage: '',
};

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case DataFlowActionTypes.UPDATE_FAILURE: {
      return {
        ...state,
        loadCounter: Math.max(0, state.loadCounter - 1),
        // errorMessage: 'Cant get data from server',
      };
    }
    case DataFlowActionTypes.REDUCE_LOAD_COUNTER: {
      return {...state, loadCounter: state.loadCounter > 0 ? state.loadCounter - 1 : 0};
    }

    case DataFlowActionTypes.GET_DASHBOARD: {
      return {
        ...state,
        errorMessage: null, loadCounter: state.loadCounter + 1
      };
    }

    case DataFlowActionTypes.STORE_GET_DASHBOARD: {
      const responseData = <Idashboard>action.payload.response['dashboard_data'];
      const data = responseData ? {
        ...state.dashboardData,
        ...responseData,
        ...(Array.isArray(responseData.sofia_profiles) ? {
          sofia_profiles: mergeEntityList(state.dashboardData.sofia_profiles, responseData.sofia_profiles),
        } : {}),
        ...(Array.isArray(responseData.sofia_gateways) ? {
          sofia_gateways: mergeEntityList(state.dashboardData.sofia_gateways, responseData.sofia_gateways),
        } : {}),
        ...(responseData.domain_sip_regs ? {
          domain_sip_regs: {...state.dashboardData.domain_sip_regs, ...responseData.domain_sip_regs},
        } : {}),
        ...(responseData.domain_verto_regs ? {
          domain_verto_regs: {...state.dashboardData.domain_verto_regs, ...responseData.domain_verto_regs},
        } : {}),
      } : state.dashboardData;

      return {
        ...state,
        dashboardData: reconcileValue(state.dashboardData, data),
        loadCounter: state.loadCounter > 0 ? state.loadCounter - 1 : 0,
      };
    }

    default: {
      return state;
    }
  }
}
