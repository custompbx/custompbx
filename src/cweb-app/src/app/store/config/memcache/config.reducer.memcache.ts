
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.memcache';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetMemcache:
    case ConfigActionTypes.UpdateMemcacheParameter:
    case ConfigActionTypes.SwitchMemcacheParameter:
    case ConfigActionTypes.AddMemcacheParameter:
    case ConfigActionTypes.DelMemcacheParameter: {
      return {...state,
        memcache: {
          ...state.memcache,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotMemcacheError: {
      return {
        ...state,
        memcache: {
          ...state.memcache,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetMemcache: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          memcache: {...state.memcache, exists: action.payload.response.exists}
        };
      }

      if (!state.memcache) {
        state = {...state, memcache: <IsimpleModule>{}};
      }

      return {
        ...state,
        memcache: {
          ...state.memcache,
          settings: {...state.memcache.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelMemcacheParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.memcache.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.memcache.settings, id);

      return {
        ...state,
        memcache: {
          ...state.memcache, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchMemcacheParameter:
    case ConfigActionTypes.StoreUpdateMemcacheParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        memcache: <IsimpleModule>{
          ...state.memcache, settings: upsertEntity(state.memcache.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewMemcacheParameter: {
      const settings = appendDraft(state.memcache.settings);

      return {
        ...state,
        memcache: {
          ...state.memcache, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewMemcacheParameter: {
      const settings = dropDraft(state.memcache.settings, action.payload.index);

      return {
        ...state,
        memcache: {
          ...state.memcache, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddMemcacheParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.memcache.settings, data, action.payload.index);

      return {
        ...state,
        memcache: <IsimpleModule>{
          ...state.memcache, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

