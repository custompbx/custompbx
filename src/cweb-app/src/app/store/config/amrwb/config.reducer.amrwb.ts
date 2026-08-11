
import {Iitem, initialState, State, IsimpleModule} from '../config.state.struct';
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

      const {[id]: toDel, ...rest} = state.amrwb.settings;

      return {
        ...state,
        amrwb: {
          ...state.amrwb, settings: {...rest, new: state.amrwb.settings.new || []},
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
          ...state.amrwb, settings: {...state.amrwb.settings, [data.id]: data},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewAmrwbParameter: {
      const rest = [
        ...state.amrwb.settings?.new || [],
        <Iitem>{}
      ];

      return {
        ...state,
        amrwb: {
          ...state.amrwb, settings: {...state.amrwb.settings, new: rest},
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewAmrwbParameter: {
      const rest = [
        ...state.amrwb.settings.new.slice(0, action.payload.index),
        null,
        ...state.amrwb.settings.new.slice(action.payload.index + 1)
      ];

      return {
        ...state,
        amrwb: {
          ...state.amrwb, settings: {...state.amrwb.settings, new: rest},
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddAmrwbParameter: {
      const data = action.payload.response.data || {};
      let rest = [...state.amrwb.settings.new || []];

      if (action.payload.index !== undefined) {
        rest = [
          ...state.amrwb.settings.new.slice(0, action.payload.index),
          null,
          ...state.amrwb.settings.new.slice(action.payload.index + 1)
        ];
      }

      return {
        ...state,
        amrwb: <IsimpleModule>{
          ...state.amrwb, settings: {...state.amrwb.settings, [data.id]: data, new: rest},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

