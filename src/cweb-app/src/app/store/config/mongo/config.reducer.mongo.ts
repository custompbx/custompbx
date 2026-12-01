
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.mongo';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetMongo:
    case ConfigActionTypes.UpdateMongoParameter:
    case ConfigActionTypes.SwitchMongoParameter:
    case ConfigActionTypes.AddMongoParameter:
    case ConfigActionTypes.DelMongoParameter: {
      return {...state,
        mongo: {
          ...state.mongo,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotMongoError: {
      return {
        ...state,
        mongo: {
          ...state.mongo,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetMongo: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          mongo: {...state.mongo, exists: action.payload.response.exists}
        };
      }

      if (!state.mongo) {
        state = {...state, mongo: <IsimpleModule>{}};
      }

      return {
        ...state,
        mongo: {
          ...state.mongo,
          settings: {...state.mongo.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelMongoParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.mongo.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.mongo.settings, id);

      return {
        ...state,
        mongo: {
          ...state.mongo, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchMongoParameter:
    case ConfigActionTypes.StoreUpdateMongoParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        mongo: <IsimpleModule>{
          ...state.mongo, settings: upsertEntity(state.mongo.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewMongoParameter: {
      const settings = appendDraft(state.mongo.settings);

      return {
        ...state,
        mongo: {
          ...state.mongo, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewMongoParameter: {
      const settings = dropDraft(state.mongo.settings, action.payload.index);

      return {
        ...state,
        mongo: {
          ...state.mongo, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddMongoParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.mongo.settings, data, action.payload.index);

      return {
        ...state,
        mongo: <IsimpleModule>{
          ...state.mongo, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

