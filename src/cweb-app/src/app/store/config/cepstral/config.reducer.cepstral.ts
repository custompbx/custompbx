
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';
import {All, ConfigActionTypes} from './config.actions.cepstral';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetCepstral:
    case ConfigActionTypes.UpdateCepstralParameter:
    case ConfigActionTypes.SwitchCepstralParameter:
    case ConfigActionTypes.AddCepstralParameter:
    case ConfigActionTypes.DelCepstralParameter: {
      return {...state,
        cepstral: {
          ...state.cepstral,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotCepstralError: {
      return {
        ...state,
        cepstral: {
          ...state.cepstral,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetCepstral: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          cepstral: {...state.cepstral, exists: action.payload.response.exists}
        };
      }

      if (!state.cepstral) {
        state = {...state, cepstral: <IsimpleModule>{}};
      }

      return {
        ...state,
        cepstral: {
          ...state.cepstral,
          settings: {...state.cepstral.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelCepstralParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.cepstral.settings[id]) {
        return {...state};
      }

      return {
        ...state,
        cepstral: {
          ...state.cepstral, settings: removeEntity(state.cepstral.settings, id),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchCepstralParameter:
    case ConfigActionTypes.StoreUpdateCepstralParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        cepstral: <IsimpleModule>{
          ...state.cepstral, settings: upsertEntity(state.cepstral.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewCepstralParameter: {
      return {
        ...state,
        cepstral: {
          ...state.cepstral, settings: appendDraft(state.cepstral.settings),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewCepstralParameter: {
      return {
        ...state,
        cepstral: {
          ...state.cepstral, settings: dropDraft(state.cepstral.settings, action.payload.index),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddCepstralParameter: {
      const data = action.payload.response.data || {};
      return {
        ...state,
        cepstral: <IsimpleModule>{
          ...state.cepstral, settings: commitDraft(state.cepstral.settings, data, action.payload.index),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

