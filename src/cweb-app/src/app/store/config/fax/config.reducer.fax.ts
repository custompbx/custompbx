
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.fax';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetFax:
    case ConfigActionTypes.UpdateFaxParameter:
    case ConfigActionTypes.SwitchFaxParameter:
    case ConfigActionTypes.AddFaxParameter:
    case ConfigActionTypes.DelFaxParameter: {
      return {...state,
        fax: {
          ...state.fax,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotFaxError: {
      return {
        ...state,
        fax: {
          ...state.fax,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetFax: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          fax: {...state.fax, exists: action.payload.response.exists}
        };
      }

      if (!state.fax) {
        state = {...state, fax: <IsimpleModule>{}};
      }

      return {
        ...state,
        fax: {
          ...state.fax,
          settings: {...state.fax.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelFaxParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.fax.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.fax.settings, id);

      return {
        ...state,
        fax: {
          ...state.fax, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchFaxParameter:
    case ConfigActionTypes.StoreUpdateFaxParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        fax: <IsimpleModule>{
          ...state.fax, settings: upsertEntity(state.fax.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewFaxParameter: {
      const settings = appendDraft(state.fax.settings);

      return {
        ...state,
        fax: {
          ...state.fax, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewFaxParameter: {
      const settings = dropDraft(state.fax.settings, action.payload.index);

      return {
        ...state,
        fax: {
          ...state.fax, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddFaxParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.fax.settings, data, action.payload.index);

      return {
        ...state,
        fax: <IsimpleModule>{
          ...state.fax, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

