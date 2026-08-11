
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.db';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetDb:
    case ConfigActionTypes.UpdateDbParameter:
    case ConfigActionTypes.SwitchDbParameter:
    case ConfigActionTypes.AddDbParameter:
    case ConfigActionTypes.DelDbParameter: {
      return {...state,
        db: {
          ...state.db,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotDbError: {
      return {
        ...state,
        db: {
          ...state.db,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetDb: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          db: {...state.db, exists: action.payload.response.exists}
        };
      }

      if (!state.db) {
        state = {...state, db: <IsimpleModule>{}};
      }

      return {
        ...state,
        db: {
          ...state.db,
          settings: {...state.db.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelDbParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.db.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.db.settings, id);

      return {
        ...state,
        db: {
          ...state.db, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchDbParameter:
    case ConfigActionTypes.StoreUpdateDbParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        db: <IsimpleModule>{
          ...state.db, settings: upsertEntity(state.db.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewDbParameter: {
      const settings = appendDraft(state.db.settings);

      return {
        ...state,
        db: {
          ...state.db, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewDbParameter: {
      const settings = dropDraft(state.db.settings, action.payload.index);

      return {
        ...state,
        db: {
          ...state.db, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddDbParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.db.settings, data, action.payload.index);

      return {
        ...state,
        db: <IsimpleModule>{
          ...state.db, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

