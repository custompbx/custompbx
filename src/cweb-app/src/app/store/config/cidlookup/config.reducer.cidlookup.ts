
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';
import {All, ConfigActionTypes} from './config.actions.cidlookup';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetCidlookup:
    case ConfigActionTypes.UpdateCidlookupParameter:
    case ConfigActionTypes.SwitchCidlookupParameter:
    case ConfigActionTypes.AddCidlookupParameter:
    case ConfigActionTypes.DelCidlookupParameter: {
      return {...state,
        cidlookup: {
          ...state.cidlookup,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotCidlookupError: {
      return {
        ...state,
        cidlookup: {
          ...state.cidlookup,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetCidlookup: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          cidlookup: {...state.cidlookup, exists: action.payload.response.exists}
        };
      }

      if (!state.cidlookup) {
        state = {...state, cidlookup: <IsimpleModule>{}};
      }

      return {
        ...state,
        cidlookup: {
          ...state.cidlookup,
          settings: {...state.cidlookup.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelCidlookupParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.cidlookup.settings[id]) {
        return {...state};
      }

      return {
        ...state,
        cidlookup: {
          ...state.cidlookup, settings: removeEntity(state.cidlookup.settings, id),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchCidlookupParameter:
    case ConfigActionTypes.StoreUpdateCidlookupParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        cidlookup: <IsimpleModule>{
          ...state.cidlookup, settings: upsertEntity(state.cidlookup.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewCidlookupParameter: {
      return {
        ...state,
        cidlookup: {
          ...state.cidlookup, settings: appendDraft(state.cidlookup.settings),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewCidlookupParameter: {
      return {
        ...state,
        cidlookup: {
          ...state.cidlookup, settings: dropDraft(state.cidlookup.settings, action.payload.index),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddCidlookupParameter: {
      const data = action.payload.response.data || {};
      return {
        ...state,
        cidlookup: <IsimpleModule>{
          ...state.cidlookup, settings: commitDraft(state.cidlookup.settings, data, action.payload.index),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

