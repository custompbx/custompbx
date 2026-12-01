
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.nibblebill';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetNibblebill:
    case ConfigActionTypes.UpdateNibblebillParameter:
    case ConfigActionTypes.SwitchNibblebillParameter:
    case ConfigActionTypes.AddNibblebillParameter:
    case ConfigActionTypes.DelNibblebillParameter: {
      return {...state,
        nibblebill: {
          ...state.nibblebill,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotNibblebillError: {
      return {
        ...state,
        nibblebill: {
          ...state.nibblebill,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetNibblebill: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          nibblebill: {...state.nibblebill, exists: action.payload.response.exists}
        };
      }

      if (!state.nibblebill) {
        state = {...state, nibblebill: <IsimpleModule>{}};
      }

      return {
        ...state,
        nibblebill: {
          ...state.nibblebill,
          settings: {...state.nibblebill.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelNibblebillParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.nibblebill.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.nibblebill.settings, id);

      return {
        ...state,
        nibblebill: {
          ...state.nibblebill, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchNibblebillParameter:
    case ConfigActionTypes.StoreUpdateNibblebillParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        nibblebill: <IsimpleModule>{
          ...state.nibblebill, settings: upsertEntity(state.nibblebill.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewNibblebillParameter: {
      const settings = appendDraft(state.nibblebill.settings);

      return {
        ...state,
        nibblebill: {
          ...state.nibblebill, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewNibblebillParameter: {
      const settings = dropDraft(state.nibblebill.settings, action.payload.index);

      return {
        ...state,
        nibblebill: {
          ...state.nibblebill, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddNibblebillParameter: {
      const data = action.payload.response.data;
      const settings = commitDraft(state.nibblebill.settings, data, action.payload.index);

      return {
        ...state,
        nibblebill: <IsimpleModule>{
          ...state.nibblebill, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

