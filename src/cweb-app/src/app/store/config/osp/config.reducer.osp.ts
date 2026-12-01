import {Iosp, initialState, State} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.osp';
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
    case ConfigActionTypes.GetOsp:
    case ConfigActionTypes.GetOspProfileParameters:
    case ConfigActionTypes.UpdateOspParameter:
    case ConfigActionTypes.SwitchOspParameter:
    case ConfigActionTypes.AddOspParameter:
    case ConfigActionTypes.DelOspParameter:
    case ConfigActionTypes.AddOspProfileParameter:
    case ConfigActionTypes.UpdateOspProfileParameter:
    case ConfigActionTypes.SwitchOspProfileParameter:
    case ConfigActionTypes.DelOspProfileParameter:
    case ConfigActionTypes.AddOspProfile:
    case ConfigActionTypes.DelOspProfile:
    case ConfigActionTypes.UpdateOspProfile: {
      return {...state,
        osp: {
          ...state.osp,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotOspError: {
      return {
        ...state,
        osp: {
          ...state.osp,
          errorMessage: action.payload.error || null,
        },
      };
    }

    // case ConfigActionTypes.StoreSwitchOspProfile:
    case ConfigActionTypes.StoreGetOsp: {
      const settings = action.payload.response.data['settings'] || {};
      const  profiles = action.payload.response.data['profiles'] || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          osp: {...state.osp, exists: action.payload.response.exists}
        };
      }

      const osp = state.osp || <Iosp>{};

      return {
        ...state,
        osp: {
          ...osp,
          settings: {...settings},
          profiles: {...profiles},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }
    case ConfigActionTypes.StoreAddOspProfile:
    case ConfigActionTypes.StoreUpdateOspProfile: {
      const data = action.payload.response.data;
      if (!data.id) {
        return {...state};
      }

      const osp = state.osp || <Iosp>{};

      return {
        ...state,
        osp: {
          ...osp,
          profiles: {...osp.profiles, [data.id]: data},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelOspParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.osp.settings[id]) {
        return {...state};
      }

      return {
        ...state,
        osp: {
          ...state.osp, settings: removeEntity(state.osp.settings, id),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchOspParameter:
    case ConfigActionTypes.StoreUpdateOspParameter: {
      const data = action.payload.response.data;

      return {
        ...state,
        osp: <Iosp>{
          ...state.osp, settings: upsertEntity(state.osp.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewOspParameter: {
      return {
        ...state,
        osp: {
          ...state.osp, settings: appendDraft(state.osp.settings),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewOspParameter: {
      return {
        ...state,
        osp: {
          ...state.osp, settings: dropDraft(state.osp.settings, action.payload.index),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddOspParameter: {
      const data = action.payload.response.data;
      return {
        ...state,
        osp: <Iosp>{
          ...state.osp,
          settings: commitDraft(state.osp.settings, data, action.payload.index),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreAddOspProfileParameter: {
      const data = action.payload.response.data;
      const parentId = data?.parent?.id || 0;
      const profile = state.osp.profiles[parentId];
      if (!profile) {
        return {...state};
      }
      return {
        ...state,
        osp: <Iosp>{
          ...state.osp,
          profiles: updateEntityParameters(
            state.osp.profiles,
            parentId,
            parameters => commitDraft(parameters, data, action.payload.index),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StorePasteOspProfileParameters: {
      const fromId = action.payload.from_id;
      const toId = action.payload.to_id;
      if (
        !fromId || !toId || !state.osp.profiles[fromId] || !state.osp.profiles[toId]
      ) {
        return {
          ...state
        };
      }

      return {
        ...state,
        osp: {
          ...state.osp,
          profiles: updateEntityParameters(
            state.osp.profiles,
            toId,
            parameters => appendSavedEntitiesAsDrafts(
              parameters,
              state.osp.profiles[fromId].parameters,
            ),
          ),
        }
      };
    }

    case ConfigActionTypes.StoreDelOspProfileParameter: {
      const data = action.payload.response.data;
      const parentId = data?.parent?.id || 0;
      const profile = state.osp.profiles[parentId];
      if (!profile) {
        return {...state};
      }

      return {
        ...state,
        osp: <Iosp>{
          ...state.osp,
          profiles: updateEntityParameters(
            state.osp.profiles,
            parentId,
            parameters => removeEntity(parameters, data.id),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreGetOspProfileParameters: {
      const data = action.payload.response.data;
      const parentId = getParentId(data);
      if (parentId === 0) {
        return {...state};
      }
      const profile = state.osp.profiles[parentId];
      if (!profile) {
        return {...state};
      }

      return {
        ...state,
        osp: <Iosp>{
          ...state.osp,
          profiles: updateEntityParameters(
            state.osp.profiles,
            parentId,
            parameters => ({...parameters, ...data}),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchOspProfileParameter:
    case ConfigActionTypes.StoreUpdateOspProfileParameter: {
      const data = action.payload.response.data;
      const parentId = getParentId(data);
      if (parentId === 0) {
        return {...state};
      }
      const profile = state.osp.profiles[parentId];
      if (!profile) {
        return {...state};
      }

      return {
        ...state,
        osp: <Iosp>{
          ...state.osp,
          profiles: updateEntityParameters(
            state.osp.profiles,
            parentId,
            parameters => upsertEntity(parameters, data),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewOspProfileParameter: {
      const id = action.payload.id;
      const profile = state.osp.profiles[id];
      if (!profile) {
        return {...state};
      }
      return {
        ...state,
        osp: {
          ...state.osp,
          profiles: updateEntityParameters(state.osp.profiles, id, appendDraft),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewOspProfileParameter: {
      const profile = state.osp.profiles[action.payload.id];
      if (!profile) {
        return {...state};
      }
      return {
        ...state,
        osp: {
          ...state.osp,
          profiles: updateEntityParameters(
            state.osp.profiles,
            action.payload.id,
            parameters => dropDraft(parameters, action.payload.index),
          ),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDelOspProfile: {
      const data = action.payload.response.data || {};
      if (!data.id) {
        return {...state};
      }
      const profile = state.osp.profiles[data.id];
      if (!profile) {
        return {...state};
      }

      const {[data.id]: toDel, ...rest} = state.osp.profiles;

      return {
        ...state,
        osp: {
          ...state.osp, profiles: {...rest},
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}
