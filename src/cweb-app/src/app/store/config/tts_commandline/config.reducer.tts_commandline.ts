
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.tts_commandline';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetTtsCommandline:
    case ConfigActionTypes.UpdateTtsCommandlineParameter:
    case ConfigActionTypes.SwitchTtsCommandlineParameter:
    case ConfigActionTypes.AddTtsCommandlineParameter:
    case ConfigActionTypes.DelTtsCommandlineParameter: {
      return {...state,
        tts_commandline: {
          ...state.tts_commandline,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotTtsCommandlineError: {
      return {
        ...state,
        tts_commandline: {
          ...state.tts_commandline,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetTtsCommandline: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          tts_commandline: {...state.tts_commandline, exists: action.payload.response.exists}
        };
      }

      if (!state.tts_commandline) {
        state = {...state, tts_commandline: <IsimpleModule>{}};
      }

      return {
        ...state,
        tts_commandline: {
          ...state.tts_commandline,
          settings: {...state.tts_commandline.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelTtsCommandlineParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.tts_commandline.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.tts_commandline.settings, id);

      return {
        ...state,
        tts_commandline: {
          ...state.tts_commandline, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchTtsCommandlineParameter:
    case ConfigActionTypes.StoreUpdateTtsCommandlineParameter: {
      const data = action.payload.response.data;

      return {
        ...state,
        tts_commandline: <IsimpleModule>{
          ...state.tts_commandline, settings: upsertEntity(state.tts_commandline.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewTtsCommandlineParameter: {
      const settings = appendDraft(state.tts_commandline.settings);

      return {
        ...state,
        tts_commandline: {
          ...state.tts_commandline, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewTtsCommandlineParameter: {
      const settings = dropDraft(state.tts_commandline.settings, action.payload.index);

      return {
        ...state,
        tts_commandline: {
          ...state.tts_commandline, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddTtsCommandlineParameter: {
      const data = action.payload.response.data;
      const settings = commitDraft(state.tts_commandline.settings, data, action.payload.index);

      return {
        ...state,
        tts_commandline: <IsimpleModule>{
          ...state.tts_commandline, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

