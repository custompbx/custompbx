
import {Iitem, initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.pocketsphinx';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetPocketsphinx:
    case ConfigActionTypes.UpdatePocketsphinxParameter:
    case ConfigActionTypes.SwitchPocketsphinxParameter:
    case ConfigActionTypes.AddPocketsphinxParameter:
    case ConfigActionTypes.DelPocketsphinxParameter: {
      return {...state,
        pocketsphinx: {
          ...state.pocketsphinx,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotPocketsphinxError: {
      return {
        ...state,
        pocketsphinx: {
          ...state.pocketsphinx,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetPocketsphinx: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          pocketsphinx: {...state.pocketsphinx, exists: action.payload.response.exists}
        };
      }

      if (!state.pocketsphinx) {
        state = {...state, pocketsphinx: <IsimpleModule>{}};
      }

      return {
        ...state,
        pocketsphinx: {
          ...state.pocketsphinx,
          settings: {...state.pocketsphinx.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelPocketsphinxParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.pocketsphinx.settings[id]) {
        return {...state};
      }

      const {[id]: toDel, ...rest} = state.pocketsphinx.settings;

      return {
        ...state,
        pocketsphinx: {
          ...state.pocketsphinx, settings: {...rest, new: state.pocketsphinx.settings.new || []},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchPocketsphinxParameter:
    case ConfigActionTypes.StoreUpdatePocketsphinxParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        pocketsphinx: <IsimpleModule>{
          ...state.pocketsphinx, settings: {...state.pocketsphinx.settings, [data.id]: data},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewPocketsphinxParameter: {
      const rest = [
        ...state.pocketsphinx.settings?.new || [],
        <Iitem>{}
      ];

      return {
        ...state,
        pocketsphinx: {
          ...state.pocketsphinx, settings: {...state.pocketsphinx.settings, new: rest},
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewPocketsphinxParameter: {
      const rest = [
        ...state.pocketsphinx.settings.new.slice(0, action.payload.index),
        null,
        ...state.pocketsphinx.settings.new.slice(action.payload.index + 1)
      ];

      return {
        ...state,
        pocketsphinx: {
          ...state.pocketsphinx, settings: {...state.pocketsphinx.settings, new: rest},
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddPocketsphinxParameter: {
      const data = action.payload.response.data;
      let rest = [...state.pocketsphinx.settings.new || []];

      if (action.payload.index !== undefined) {
        rest = [
          ...state.pocketsphinx.settings.new.slice(0, action.payload.index),
          null,
          ...state.pocketsphinx.settings.new.slice(action.payload.index + 1)
        ];
      }

      return {
        ...state,
        pocketsphinx: <IsimpleModule>{
          ...state.pocketsphinx, settings: {...state.pocketsphinx.settings, [data.id]: data, new: rest},
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

