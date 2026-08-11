
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';
import {All, ConfigActionTypes} from './config.actions.amr';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetAmr:
    case ConfigActionTypes.UpdateAmrParameter:
    case ConfigActionTypes.SwitchAmrParameter:
    case ConfigActionTypes.AddAmrParameter:
    case ConfigActionTypes.DelAmrParameter: {
      return {...state,
        amr: {
          ...state.amr,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotAmrError: {
      return {
        ...state,
        amr: {
          ...state.amr,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetAmr: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          amr: {...state.amr, exists: action.payload.response.exists}
        };
      }

      if (!state.amr) {
        state = {...state, amr: <IsimpleModule>{}};
      }

      return {
        ...state,
        amr: {
          ...state.amr,
          settings: {...state.amr.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelAmrParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.amr.settings[id]) {
        return {...state};
      }

      return {
        ...state,
        amr: {
          ...state.amr, settings: removeEntity(state.amr.settings, id),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchAmrParameter:
    case ConfigActionTypes.StoreUpdateAmrParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        amr: <IsimpleModule>{
          ...state.amr, settings: upsertEntity(state.amr.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewAmrParameter: {
      return {
        ...state,
        amr: {
          ...state.amr, settings: appendDraft(state.amr.settings),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewAmrParameter: {
      return {
        ...state,
        amr: {
          ...state.amr, settings: dropDraft(state.amr.settings, action.payload.index),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddAmrParameter: {
      const data = action.payload.response.data || {};
      return {
        ...state,
        amr: <IsimpleModule>{
          ...state.amr, settings: commitDraft(state.amr.settings, data, action.payload.index),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

