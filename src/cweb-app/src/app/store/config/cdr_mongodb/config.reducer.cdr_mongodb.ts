
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.cdr_mongodb';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetCdrMongodb:
    case ConfigActionTypes.UpdateCdrMongodbParameter:
    case ConfigActionTypes.SwitchCdrMongodbParameter:
    case ConfigActionTypes.AddCdrMongodbParameter:
    case ConfigActionTypes.DelCdrMongodbParameter: {
      return {...state,
        cdr_mongodb: {
          ...state.cdr_mongodb,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotCdrMongodbError: {
      return {
        ...state,
        cdr_mongodb: {
          ...state.cdr_mongodb,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetCdrMongodb: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          cdr_mongodb: {...state.cdr_mongodb, exists: action.payload.response.exists}
        };
      }

      if (!state.cdr_mongodb) {
        state = {...state, cdr_mongodb: <IsimpleModule>{}};
      }

      return {
        ...state,
        cdr_mongodb: {
          ...state.cdr_mongodb,
          settings: {...state.cdr_mongodb.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelCdrMongodbParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.cdr_mongodb.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.cdr_mongodb.settings, id);

      return {
        ...state,
        cdr_mongodb: {
          ...state.cdr_mongodb, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchCdrMongodbParameter:
    case ConfigActionTypes.StoreUpdateCdrMongodbParameter: {
      const data = action.payload.response.data;

      return {
        ...state,
        cdr_mongodb: <IsimpleModule>{
          ...state.cdr_mongodb, settings: upsertEntity(state.cdr_mongodb.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewCdrMongodbParameter: {
      const settings = appendDraft(state.cdr_mongodb.settings);

      return {
        ...state,
        cdr_mongodb: {
          ...state.cdr_mongodb, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewCdrMongodbParameter: {
      const settings = dropDraft(state.cdr_mongodb.settings, action.payload.index);

      return {
        ...state,
        cdr_mongodb: {
          ...state.cdr_mongodb, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddCdrMongodbParameter: {
      const data = action.payload.response.data;
      const settings = commitDraft(state.cdr_mongodb.settings, data, action.payload.index);

      return {
        ...state,
        cdr_mongodb: <IsimpleModule>{
          ...state.cdr_mongodb, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

