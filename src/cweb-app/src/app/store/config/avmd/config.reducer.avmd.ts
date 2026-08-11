
import {Iitem, initialState, State, IsimpleModule} from '../config.state.struct';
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

      const {[id]: toDel, ...rest} = state.avmd.settings;

      return {
        ...state,
        avmd: {
          ...state.avmd, settings: {...rest, new: state.avmd.settings.new || []},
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
          ...state.avmd, settings: {...state.avmd.settings, [data.id]: data},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewAvmdParameter: {
      const rest = [
        ...state.avmd.settings?.new || [],
        <Iitem>{}
      ];

      return {
        ...state,
        avmd: {
          ...state.avmd, settings: {...state.avmd.settings, new: rest},
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewAvmdParameter: {
      const rest = [
        ...state.avmd.settings.new.slice(0, action.payload.index),
        null,
        ...state.avmd.settings.new.slice(action.payload.index + 1)
      ];

      return {
        ...state,
        avmd: {
          ...state.avmd, settings: {...state.avmd.settings, new: rest},
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddAvmdParameter: {
      const data = action.payload.response.data || {};
      let rest = [...state.avmd.settings.new || []];

      if (action.payload.index !== undefined) {
        rest = [
          ...state.avmd.settings.new.slice(0, action.payload.index),
          null,
          ...state.avmd.settings.new.slice(action.payload.index + 1)
        ];
      }

      return {
        ...state,
        avmd: <IsimpleModule>{
          ...state.avmd, settings: {...state.avmd.settings, [data.id]: data, new: rest},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

