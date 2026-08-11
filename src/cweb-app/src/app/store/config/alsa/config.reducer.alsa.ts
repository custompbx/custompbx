import {initialState, State, IsimpleModule} from '../config.state.struct';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';
import {All, ConfigActionTypes} from './config.actions.alsa';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetAlsa:
    case ConfigActionTypes.UpdateAlsaParameter:
    case ConfigActionTypes.SwitchAlsaParameter:
    case ConfigActionTypes.AddAlsaParameter:
    case ConfigActionTypes.DelAlsaParameter: {
      return {...state,
        alsa: {
          ...state.alsa,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotAlsaError: {
      return {
        ...state,
        alsa: {
          ...state.alsa,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetAlsa: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          alsa: {...state.alsa, exists: action.payload.response.exists}
        };
      }

      if (!state.alsa) {
        state = {...state, alsa: <IsimpleModule>{}};
      }

      return {
        ...state,
        alsa: {
          ...state.alsa,
          settings: {...state.alsa.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelAlsaParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.alsa.settings[id]) {
        return {...state};
      }

      return {
        ...state,
        alsa: {
          ...state.alsa, settings: removeEntity(state.alsa.settings, id),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchAlsaParameter:
    case ConfigActionTypes.StoreUpdateAlsaParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        alsa: <IsimpleModule>{
          ...state.alsa, settings: upsertEntity(state.alsa.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewAlsaParameter: {
      return {
        ...state,
        alsa: {
          ...state.alsa, settings: appendDraft(state.alsa.settings),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewAlsaParameter: {
      return {
        ...state,
        alsa: {
          ...state.alsa, settings: dropDraft(state.alsa.settings, action.payload.index),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddAlsaParameter: {
      const data = action.payload.response.data || {};
      if (!data.id) {
        return {...state};
      }
      return {
        ...state,
        alsa: <IsimpleModule>{
          ...state.alsa, settings: commitDraft(state.alsa.settings, data, action.payload.index),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

