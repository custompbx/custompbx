
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.easyroute';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetEasyroute:
    case ConfigActionTypes.UpdateEasyrouteParameter:
    case ConfigActionTypes.SwitchEasyrouteParameter:
    case ConfigActionTypes.AddEasyrouteParameter:
    case ConfigActionTypes.DelEasyrouteParameter: {
      return {...state,
        easyroute: {
          ...state.easyroute,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotEasyrouteError: {
      return {
        ...state,
        easyroute: {
          ...state.easyroute,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetEasyroute: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          easyroute: {...state.easyroute, exists: action.payload.response.exists}
        };
      }

      if (!state.easyroute) {
        state = {...state, easyroute: <IsimpleModule>{}};
      }

      return {
        ...state,
        easyroute: {
          ...state.easyroute,
          settings: {...state.easyroute.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelEasyrouteParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.easyroute.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.easyroute.settings, id);

      return {
        ...state,
        easyroute: {
          ...state.easyroute, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchEasyrouteParameter:
    case ConfigActionTypes.StoreUpdateEasyrouteParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        easyroute: <IsimpleModule>{
          ...state.easyroute, settings: upsertEntity(state.easyroute.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewEasyrouteParameter: {
      const settings = appendDraft(state.easyroute.settings);

      return {
        ...state,
        easyroute: {
          ...state.easyroute, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewEasyrouteParameter: {
      const settings = dropDraft(state.easyroute.settings, action.payload.index);

      return {
        ...state,
        easyroute: {
          ...state.easyroute, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddEasyrouteParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.easyroute.settings, data, action.payload.index);

      return {
        ...state,
        easyroute: <IsimpleModule>{
          ...state.easyroute, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

