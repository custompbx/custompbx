import {Idirectory, initialState, State} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.directory';
import {getParentId} from '../config.reducers';
import {
  appendDraft,
  appendSavedEntitiesAsDrafts,
  commitDraft,
  dropDraft,
  removeEntity,
  updateEntityParameters,
  upsertEntity,
} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetDirectory:
    case ConfigActionTypes.GetDirectoryProfileParameters:
    case ConfigActionTypes.UpdateDirectoryParameter:
    case ConfigActionTypes.SwitchDirectoryParameter:
    case ConfigActionTypes.AddDirectoryParameter:
    case ConfigActionTypes.DelDirectoryParameter:
    case ConfigActionTypes.AddDirectoryProfileParameter:
    case ConfigActionTypes.UpdateDirectoryProfileParameter:
    case ConfigActionTypes.SwitchDirectoryProfileParameter:
    case ConfigActionTypes.DelDirectoryProfileParameter:
    case ConfigActionTypes.AddDirectoryProfile:
    case ConfigActionTypes.DelDirectoryProfile:
    case ConfigActionTypes.UpdateDirectoryProfile: {
      return {...state,
        directory: {
          ...state.directory,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotDirectoryError: {
      return {
        ...state,
        directory: {
          ...state.directory,
          errorMessage: action.payload.error || null,
        },
      };
    }

    // case ConfigActionTypes.StoreSwitchDirectoryProfile:
    case ConfigActionTypes.StoreGetDirectory: {
      const settings = action.payload.response.data['settings'] || {};
      const profiles = action.payload.response.data['profiles'] || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          directory: {...state.directory, exists: action.payload.response.exists}
        };
      }

      const directory = state.directory || <Idirectory>{};

      return {
        ...state,
        directory: {
          ...directory,
          settings: {...directory.settings, ...settings},
          profiles: {...directory.profiles, ...profiles},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreAddDirectoryProfile:
    case ConfigActionTypes.StoreUpdateDirectoryProfile: {
      const data = action.payload.response.data || {};
      if (!data.id) {
        return {...state};
      }

      const directory = state.directory || <Idirectory>{};

      return {
        ...state,
        directory: {
          ...directory,
          profiles: {...directory.profiles, [data.id]: data},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelDirectoryParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.directory.settings[id]) {
        return {...state};
      }

      return {
        ...state,
        directory: {
          ...state.directory, settings: removeEntity(state.directory.settings, id),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchDirectoryParameter:
    case ConfigActionTypes.StoreUpdateDirectoryParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        directory: <Idirectory>{
          ...state.directory, settings: upsertEntity(state.directory.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewDirectoryParameter: {
      return {
        ...state,
        directory: {
          ...state.directory, settings: appendDraft(state.directory.settings),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewDirectoryParameter: {
      return {
        ...state,
        directory: {
          ...state.directory,
          settings: dropDraft(state.directory.settings, action.payload.index),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddDirectoryParameter: {
      const data = action.payload.response.data || {};
      return {
        ...state,
        directory: <Idirectory>{
          ...state.directory,
          settings: commitDraft(state.directory.settings, data, action.payload.index),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreAddDirectoryProfileParameter: {
      const data = action.payload.response.data || {};
      const parentId = data?.parent?.id || 0;
      const profile = state.directory.profiles[parentId];
      if (!profile) {
        return {...state};
      }
      return {
        ...state,
        directory: <Idirectory>{
          ...state.directory,
          profiles: updateEntityParameters(
            state.directory.profiles,
            parentId,
            parameters => commitDraft(parameters, data, action.payload.index),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StorePasteDirectoryProfileParameters: {
      const fromId = action.payload.from_id;
      const toId = action.payload.to_id;
      if (
        !fromId || !toId || !state.directory.profiles[fromId] || !state.directory.profiles[toId]
      ) {
        return {
          ...state
        };
      }

      return {
        ...state,
        directory: {
          ...state.directory,
          profiles: updateEntityParameters(
            state.directory.profiles,
            toId,
            parameters => appendSavedEntitiesAsDrafts(
              parameters,
              state.directory.profiles[fromId].parameters,
            ),
          ),
        }
      };
    }

    case ConfigActionTypes.StoreDelDirectoryProfileParameter: {
      const data = action.payload.response.data || {};
      const parentId = data?.parent?.id || 0;
      const profile = state.directory.profiles[parentId];
      if (!profile || !profile.parameters[data.id]) {
        return {...state};
      }

      return {
        ...state,
        directory: <Idirectory>{
          ...state.directory,
          profiles: updateEntityParameters(
            state.directory.profiles,
            parentId,
            parameters => removeEntity(parameters, data.id),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreGetDirectoryProfileParameters: {
      const data = action.payload.response.data || {};
      const parentId = getParentId(data);
      if (parentId === 0) {
        return {...state};
      }
      const profile = state.directory.profiles[parentId];
      if (!profile) {
        return {...state};
      }

      return {
        ...state,
        directory: <Idirectory>{
          ...state.directory,
          profiles: updateEntityParameters(
            state.directory.profiles,
            parentId,
            parameters => ({...parameters, ...data}),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchDirectoryProfileParameter:
    case ConfigActionTypes.StoreUpdateDirectoryProfileParameter: {
      const data = action.payload.response.data || {};
      const parentId = getParentId(data);
      if (parentId === 0) {
        return {...state};
      }
      const profile = state.directory.profiles[parentId];
      if (!profile) {
        return {...state};
      }

      return {
        ...state,
        directory: <Idirectory>{
          ...state.directory,
          profiles: updateEntityParameters(
            state.directory.profiles,
            parentId,
            parameters => upsertEntity(parameters, data),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewDirectoryProfileParameter: {
      const profile = state.directory.profiles[action.payload.id];
      if (!profile) {
        return {...state};
      }
      return {
        ...state,
        directory: {
          ...state.directory,
          profiles: updateEntityParameters(
            state.directory.profiles,
            action.payload.id,
            appendDraft,
          ),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewDirectoryProfileParameter: {
      const profile = state.directory.profiles[action.payload.id];
      if (!profile) {
        return {...state};
      }
      return {
        ...state,
        directory: {
          ...state.directory,
          profiles: updateEntityParameters(
            state.directory.profiles,
            action.payload.id,
            parameters => dropDraft(parameters, action.payload.index),
          ),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDelDirectoryProfile: {
      const id = action.payload.response.data?.id || 0;
      const profile = state.directory.profiles[id];
      if (!profile) {
        return {...state};
      }

      const {[id]: toDel, ...rest} = state.directory.profiles;

      return {
        ...state,
        directory: {
          ...state.directory, profiles: {...rest},
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}
