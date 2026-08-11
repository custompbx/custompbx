
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.opus';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetOpus:
    case ConfigActionTypes.UpdateOpusParameter:
    case ConfigActionTypes.SwitchOpusParameter:
    case ConfigActionTypes.AddOpusParameter:
    case ConfigActionTypes.DelOpusParameter: {
      return {...state,
        opus: {
          ...state.opus,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotOpusError: {
      return {
        ...state,
        opus: {
          ...state.opus,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetOpus: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          opus: {...state.opus, exists: action.payload.response.exists}
        };
      }

      if (!state.opus) {
        state = {...state, opus: <IsimpleModule>{}};
      }

      return {
        ...state,
        opus: {
          ...state.opus,
          settings: {...state.opus.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelOpusParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.opus.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.opus.settings, id);

      return {
        ...state,
        opus: {
          ...state.opus, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchOpusParameter:
    case ConfigActionTypes.StoreUpdateOpusParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        opus: <IsimpleModule>{
          ...state.opus, settings: upsertEntity(state.opus.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewOpusParameter: {
      const settings = appendDraft(state.opus.settings);

      return {
        ...state,
        opus: {
          ...state.opus, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewOpusParameter: {
      const settings = dropDraft(state.opus.settings, action.payload.index);

      return {
        ...state,
        opus: {
          ...state.opus, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddOpusParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.opus.settings, data, action.payload.index);

      return {
        ...state,
        opus: <IsimpleModule>{
          ...state.opus, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

