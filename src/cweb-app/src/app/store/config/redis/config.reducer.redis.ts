
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.redis';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetRedis:
    case ConfigActionTypes.UpdateRedisParameter:
    case ConfigActionTypes.SwitchRedisParameter:
    case ConfigActionTypes.AddRedisParameter:
    case ConfigActionTypes.DelRedisParameter: {
      return {...state,
        redis: {
          ...state.redis,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotRedisError: {
      return {
        ...state,
        redis: {
          ...state.redis,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetRedis: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          redis: {...state.redis, exists: action.payload.response.exists}
        };
      }

      if (!state.redis) {
        state = {...state, redis: <IsimpleModule>{}};
      }

      return {
        ...state,
        redis: {
          ...state.redis,
          settings: {...state.redis.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelRedisParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.redis.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.redis.settings, id);

      return {
        ...state,
        redis: {
          ...state.redis, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchRedisParameter:
    case ConfigActionTypes.StoreUpdateRedisParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        redis: <IsimpleModule>{
          ...state.redis, settings: upsertEntity(state.redis.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewRedisParameter: {
      const settings = appendDraft(state.redis.settings);

      return {
        ...state,
        redis: {
          ...state.redis, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewRedisParameter: {
      const settings = dropDraft(state.redis.settings, action.payload.index);

      return {
        ...state,
        redis: {
          ...state.redis, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddRedisParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.redis.settings, data, action.payload.index);

      return {
        ...state,
        redis: <IsimpleModule>{
          ...state.redis, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

