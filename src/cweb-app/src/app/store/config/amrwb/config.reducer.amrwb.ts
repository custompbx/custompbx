
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';
import {All, ConfigActionTypes} from './config.actions.amrwb';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetAmrwb:
    case ConfigActionTypes.UpdateAmrwbParameter:
    case ConfigActionTypes.SwitchAmrwbParameter:
    case ConfigActionTypes.AddAmrwbParameter:
    case ConfigActionTypes.DelAmrwbParameter: {
      return {...state,
        amrwb: {
          ...state.amrwb,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotAmrwbError: {
      return {
        ...state,
        amrwb: {
          ...state.amrwb,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetAmrwb: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          amrwb: {...state.amrwb, exists: action.payload.response.exists}
        };
      }

      if (!state.amrwb) {
        state = {...state, amrwb: <IsimpleModule>{}};
      }

      return {
        ...state,
        amrwb: {
          ...state.amrwb,
          settings: {...state.amrwb.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelAmrwbParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.amrwb.settings[id]) {
        return {...state};
      }

      return {
        ...state,
        amrwb: {
          ...state.amrwb, settings: removeEntity(state.amrwb.settings, id),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchAmrwbParameter:
    case ConfigActionTypes.StoreUpdateAmrwbParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        amrwb: <IsimpleModule>{
          ...state.amrwb, settings: upsertEntity(state.amrwb.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewAmrwbParameter: {
      return {
        ...state,
        amrwb: {
          ...state.amrwb, settings: appendDraft(state.amrwb.settings),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewAmrwbParameter: {
      return {
        ...state,
        amrwb: {
          ...state.amrwb, settings: dropDraft(state.amrwb.settings, action.payload.index),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddAmrwbParameter: {
      const data = action.payload.response.data || {};
      return {
        ...state,
        amrwb: <IsimpleModule>{
          ...state.amrwb, settings: commitDraft(state.amrwb.settings, data, action.payload.index),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

