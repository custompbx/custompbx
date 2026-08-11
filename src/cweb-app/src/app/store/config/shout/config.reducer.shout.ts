
import {Iitem, initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.shout';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetShout:
    case ConfigActionTypes.UpdateShoutParameter:
    case ConfigActionTypes.SwitchShoutParameter:
    case ConfigActionTypes.AddShoutParameter:
    case ConfigActionTypes.DelShoutParameter: {
      return {...state,
        shout: {
          ...state.shout,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotShoutError: {
      return {
        ...state,
        shout: {
          ...state.shout,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetShout: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          shout: {...state.shout, exists: action.payload.response.exists}
        };
      }

      if (!state.shout) {
        state = {...state, shout: <IsimpleModule>{}};
      }

      return {
        ...state,
        shout: {
          ...state.shout,
          settings: {...state.shout.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelShoutParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.shout.settings[id]) {
        return {...state};
      }

      const {[id]: toDel, ...rest} = state.shout.settings;

      return {
        ...state,
        shout: {
          ...state.shout, settings: {...rest, new: state.shout.settings.new || []},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchShoutParameter:
    case ConfigActionTypes.StoreUpdateShoutParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        shout: <IsimpleModule>{
          ...state.shout, settings: {...state.shout.settings, [data.id]: data},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewShoutParameter: {
      const rest = [
        ...state.shout.settings?.new || [],
        <Iitem>{}
      ];

      return {
        ...state,
        shout: {
          ...state.shout, settings: {...state.shout.settings, new: rest},
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewShoutParameter: {
      const rest = [
        ...state.shout.settings.new.slice(0, action.payload.index),
        null,
        ...state.shout.settings.new.slice(action.payload.index + 1)
      ];

      return {
        ...state,
        shout: {
          ...state.shout, settings: {...state.shout.settings, new: rest},
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddShoutParameter: {
      const data = action.payload.response.data || {};
      let rest = [...state.shout.settings.new || []];

      if (action.payload.index !== undefined) {
        rest = [
          ...state.shout.settings.new.slice(0, action.payload.index),
          null,
          ...state.shout.settings.new.slice(action.payload.index + 1)
        ];
      }

      return {
        ...state,
        shout: <IsimpleModule>{
          ...state.shout, settings: {...state.shout.settings, [data.id]: data, new: rest},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

