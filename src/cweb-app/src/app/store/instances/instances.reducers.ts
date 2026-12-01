import {All, ConfigActionTypes} from './instances.actions';
import {mergeEntityRecord, reconcileValue} from '../entity-state';

export interface State {
  instances: object;
  currentInstanceId: number;
  errorMessage: string | null;
}

export const initialState: State = {
  instances: <Iinstances>{},
  currentInstanceId: 0,
  errorMessage: '',
};

export interface Iinstances {
  [index: number]: {
    id: number,
    name: string,
    host: string,
    port: number,
    auth: string,
    token: string,
    description: string,
    enabled: boolean,
  };
}

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.UpdateInstanceDescription:
    case ConfigActionTypes.GetInstances: {
      return {...state, errorMessage: null};
    }

    case ConfigActionTypes.StoreGotInstancesError: {
      return {
        ...state,
        errorMessage: action.payload.error || null,
      };
    }

    case ConfigActionTypes.StoreGetInstances: {
      return {
        ...state,
        instances: reconcileValue(state.instances, action.payload.response.fs_instances || {}),
        currentInstanceId: action.payload.response.id || 0,
        errorMessage: action.payload.error || null,
      };
    }

    case ConfigActionTypes.StoreUpdateInstanceDescription: {
      return {
        ...state,
        instances: mergeEntityRecord(state.instances as Iinstances, action.payload.response.fs_instances),
        errorMessage: action.payload.error || null,
      };
    }

    default: {
      return state;
    }
  }
}
