
import {Iitem, initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.tts_commandline';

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

      const {[id]: toDel, ...rest} = state.tts_commandline.settings;

      return {
        ...state,
        tts_commandline: {
          ...state.tts_commandline, settings: {...rest, new: state.tts_commandline.settings.new || []},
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
          ...state.tts_commandline, settings: {...state.tts_commandline.settings, [data.id]: data},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewTtsCommandlineParameter: {
      const rest = [
        ...state.tts_commandline.settings?.new || [],
        <Iitem>{}
      ];

      return {
        ...state,
        tts_commandline: {
          ...state.tts_commandline, settings: {...state.tts_commandline.settings, new: rest},
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewTtsCommandlineParameter: {
      const rest = [
        ...state.tts_commandline.settings.new.slice(0, action.payload.index),
        null,
        ...state.tts_commandline.settings.new.slice(action.payload.index + 1)
      ];

      return {
        ...state,
        tts_commandline: {
          ...state.tts_commandline, settings: {...state.tts_commandline.settings, new: rest},
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddTtsCommandlineParameter: {
      const data = action.payload.response.data;
      let rest = [...state.tts_commandline.settings.new || []];

      if (action.payload.index !== undefined) {
        rest = [
          ...state.tts_commandline.settings.new.slice(0, action.payload.index),
          null,
          ...state.tts_commandline.settings.new.slice(action.payload.index + 1)
        ];
      }

      return {
        ...state,
        tts_commandline: <IsimpleModule>{
          ...state.tts_commandline, settings: {...state.tts_commandline.settings, [data.id]: data, new: rest},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

