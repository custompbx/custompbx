
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.oreka';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetOreka:
    case ConfigActionTypes.UpdateOrekaParameter:
    case ConfigActionTypes.SwitchOrekaParameter:
    case ConfigActionTypes.AddOrekaParameter:
    case ConfigActionTypes.DelOrekaParameter: {
      return {...state,
        oreka: {
          ...state.oreka,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotOrekaError: {
      return {
        ...state,
        oreka: {
          ...state.oreka,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetOreka: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          oreka: {...state.oreka, exists: action.payload.response.exists}
        };
      }

      if (!state.oreka) {
        state = {...state, oreka: <IsimpleModule>{}};
      }

      return {
        ...state,
        oreka: {
          ...state.oreka,
          settings: {...state.oreka.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelOrekaParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.oreka.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.oreka.settings, id);

      return {
        ...state,
        oreka: {
          ...state.oreka, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchOrekaParameter:
    case ConfigActionTypes.StoreUpdateOrekaParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        oreka: <IsimpleModule>{
          ...state.oreka, settings: upsertEntity(state.oreka.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewOrekaParameter: {
      const settings = appendDraft(state.oreka.settings);

      return {
        ...state,
        oreka: {
          ...state.oreka, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewOrekaParameter: {
      const settings = dropDraft(state.oreka.settings, action.payload.index);

      return {
        ...state,
        oreka: {
          ...state.oreka, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddOrekaParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.oreka.settings, data, action.payload.index);

      return {
        ...state,
        oreka: <IsimpleModule>{
          ...state.oreka, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

