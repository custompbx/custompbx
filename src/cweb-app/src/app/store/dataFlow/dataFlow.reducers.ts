import {All, DataFlowActionTypes} from './dataFlow.actions';
import {mergeEntityList, reconcileValue} from '../entity-state';

export interface State {
  dashboardData: Idashboard;
  errorMessage: string | null;
}

export interface Idashboard {
  timestamp?: string;
  hostname?: string;
  os?: string;
  platform?: string;
  cpu_model?: string;
  cpu_frequency?: number;
  dynamic_metrics?: IdynamicMetrics;
  custompbx?: CustomPBXMetrics;
  freeswitch?: FreeSWITCHMetrics;
  services?: {postgresql: boolean; esl: boolean};
  calls_counter?: {answered: number; total: number};
  domain_sip_regs?: Record<string, number>;
  domain_verto_regs?: Record<string, number>;
  sofia_profiles?: Iprofile[];
  sofia_gateways?: Igateway[];
  sofia_snapshot?: boolean;
}

export interface CustomPBXMetrics {
  version: string;
  uptime_seconds: number;
  cpu_percent?: number;
  rss_bytes?: number;
  goroutines: number;
  hep_collector?: {
    queue_depth: number;
    queue_capacity: number;
    dropped_packets: number;
  };
}

export interface FreeSWITCHMetrics {
  heartbeat_at?: string;
  hostname?: string;
  version?: string;
  uptime_seconds?: number;
  sessions?: number;
  session_limit?: number;
  sessions_peak_five_min?: number;
  sessions_since_start?: number;
  sessions_per_second?: number;
  sessions_per_sec_limit?: number;
  sessions_per_sec_peak_five_min?: number;
  idle_cpu?: number;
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
  total_memory?: number;
  free_memory?: number;
  percentage_used_memory?: number;
  total_disc_space?: number;
  free_disk_space?: number;
  percentage_disk_usage?: number;
  core_utilization?: number[];
}

export const initialState: State = {
  dashboardData: {},
  errorMessage: '',
};

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case DataFlowActionTypes.UPDATE_FAILURE: {
      return {
        ...state,
        // errorMessage: 'Cant get data from server',
      };
    }
    case DataFlowActionTypes.GET_DASHBOARD: {
      return {
        ...state,
        errorMessage: null
      };
    }

    case DataFlowActionTypes.STORE_GET_DASHBOARD: {
      const responseData = <Idashboard>action.payload.response['dashboard_data'];
      const data = responseData ? {
        ...state.dashboardData,
        ...responseData,
        ...(responseData.sofia_snapshot ? {
          sofia_profiles: responseData.sofia_profiles ?? [],
          sofia_gateways: responseData.sofia_gateways ?? [],
        } : Array.isArray(responseData.sofia_profiles) ? {
          sofia_profiles: mergeEntityList(state.dashboardData.sofia_profiles, responseData.sofia_profiles),
        } : {}),
        ...(!responseData.sofia_snapshot && Array.isArray(responseData.sofia_gateways) ? {
          sofia_gateways: mergeEntityList(state.dashboardData.sofia_gateways, responseData.sofia_gateways),
        } : {}),
        ...(!responseData.services && responseData.domain_sip_regs ? {
          domain_sip_regs: {...state.dashboardData.domain_sip_regs, ...responseData.domain_sip_regs},
        } : {}),
        ...(responseData.domain_verto_regs ? {
          domain_verto_regs: {...state.dashboardData.domain_verto_regs, ...responseData.domain_verto_regs},
        } : {}),
      } : state.dashboardData;

      return {
        ...state,
        dashboardData: reconcileValue(state.dashboardData, data),
      };
    }

    default: {
      return state;
    }
  }
}
