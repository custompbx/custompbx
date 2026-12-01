
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.zeroconf';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetZeroconf:
    case ConfigActionTypes.UpdateZeroconfParameter:
    case ConfigActionTypes.SwitchZeroconfParameter:
    case ConfigActionTypes.AddZeroconfParameter:
    case ConfigActionTypes.DelZeroconfParameter: {
      return {...state,
        zeroconf: {
          ...state.zeroconf,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotZeroconfError: {
      return {
        ...state,
        zeroconf: {
          ...state.zeroconf,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetZeroconf: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          zeroconf: {...state.zeroconf, exists: action.payload.response.exists}
        };
      }

      if (!state.zeroconf) {
        state = {...state, zeroconf: <IsimpleModule>{}};
      }

      return {
        ...state,
        zeroconf: {
          ...state.zeroconf,
          settings: {...state.zeroconf.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelZeroconfParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.zeroconf.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.zeroconf.settings, id);

      return {
        ...state,
        zeroconf: {
          ...state.zeroconf, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchZeroconfParameter:
    case ConfigActionTypes.StoreUpdateZeroconfParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        zeroconf: <IsimpleModule>{
          ...state.zeroconf, settings: upsertEntity(state.zeroconf.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewZeroconfParameter: {
      const settings = appendDraft(state.zeroconf.settings);

      return {
        ...state,
        zeroconf: {
          ...state.zeroconf, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewZeroconfParameter: {
      const settings = dropDraft(state.zeroconf.settings, action.payload.index);

      return {
        ...state,
        zeroconf: {
          ...state.zeroconf, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddZeroconfParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.zeroconf.settings, data, action.payload.index);

      return {
        ...state,
        zeroconf: <IsimpleModule>{
          ...state.zeroconf, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

