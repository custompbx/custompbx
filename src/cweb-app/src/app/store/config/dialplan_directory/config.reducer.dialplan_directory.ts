
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.dialplan_directory';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetDialplanDirectory:
    case ConfigActionTypes.UpdateDialplanDirectoryParameter:
    case ConfigActionTypes.SwitchDialplanDirectoryParameter:
    case ConfigActionTypes.AddDialplanDirectoryParameter:
    case ConfigActionTypes.DelDialplanDirectoryParameter: {
      return {...state,
        dialplan_directory: {
          ...state.dialplan_directory,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotDialplanDirectoryError: {
      return {
        ...state,
        dialplan_directory: {
          ...state.dialplan_directory,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetDialplanDirectory: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          dialplan_directory: {...state.dialplan_directory, exists: action.payload.response.exists}
        };
      }

      if (!state.dialplan_directory) {
        state = {...state, dialplan_directory: <IsimpleModule>{}};
      }

      return {
        ...state,
        dialplan_directory: {
          ...state.dialplan_directory,
          settings: {...state.dialplan_directory.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelDialplanDirectoryParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.dialplan_directory.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.dialplan_directory.settings, id);

      return {
        ...state,
        dialplan_directory: {
          ...state.dialplan_directory, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchDialplanDirectoryParameter:
    case ConfigActionTypes.StoreUpdateDialplanDirectoryParameter: {
      const data = action.payload.response.data;

      return {
        ...state,
        dialplan_directory: <IsimpleModule>{
          ...state.dialplan_directory, settings: upsertEntity(state.dialplan_directory.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewDialplanDirectoryParameter: {
      const settings = appendDraft(state.dialplan_directory.settings);

      return {
        ...state,
        dialplan_directory: {
          ...state.dialplan_directory, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewDialplanDirectoryParameter: {
      const settings = dropDraft(state.dialplan_directory.settings, action.payload.index);

      return {
        ...state,
        dialplan_directory: {
          ...state.dialplan_directory, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddDialplanDirectoryParameter: {
      const data = action.payload.response.data;
      const settings = commitDraft(state.dialplan_directory.settings, data, action.payload.index);

      return {
        ...state,
        dialplan_directory: <IsimpleModule>{
          ...state.dialplan_directory, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

