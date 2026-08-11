
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';
import {All, ConfigActionTypes} from './config.actions.avmd';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetAvmd:
    case ConfigActionTypes.UpdateAvmdParameter:
    case ConfigActionTypes.SwitchAvmdParameter:
    case ConfigActionTypes.AddAvmdParameter:
    case ConfigActionTypes.DelAvmdParameter: {
      return {...state,
        avmd: {
          ...state.avmd,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotAvmdError: {
      return {
        ...state,
        avmd: {
          ...state.avmd,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetAvmd: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          avmd: {...state.avmd, exists: action.payload.response.exists}
        };
      }

      if (!state.avmd) {
        state = {...state, avmd: <IsimpleModule>{}};
      }

      return {
        ...state,
        avmd: {
          ...state.avmd,
          settings: {...state.avmd.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelAvmdParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.avmd.settings[id]) {
        return {...state};
      }

      return {
        ...state,
        avmd: {
          ...state.avmd, settings: removeEntity(state.avmd.settings, id),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchAvmdParameter:
    case ConfigActionTypes.StoreUpdateAvmdParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        avmd: <IsimpleModule>{
          ...state.avmd, settings: upsertEntity(state.avmd.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewAvmdParameter: {
      return {
        ...state,
        avmd: {
          ...state.avmd, settings: appendDraft(state.avmd.settings),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewAvmdParameter: {
      return {
        ...state,
        avmd: {
          ...state.avmd, settings: dropDraft(state.avmd.settings, action.payload.index),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddAvmdParameter: {
      const data = action.payload.response.data || {};
      return {
        ...state,
        avmd: <IsimpleModule>{
          ...state.avmd, settings: commitDraft(state.avmd.settings, data, action.payload.index),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

