import {Ilcr, initialState, State} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.lcr';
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
    case ConfigActionTypes.GetLcr:
    case ConfigActionTypes.GetLcrProfileParameters:
    case ConfigActionTypes.UpdateLcrParameter:
    case ConfigActionTypes.SwitchLcrParameter:
    case ConfigActionTypes.AddLcrParameter:
    case ConfigActionTypes.DelLcrParameter:
    case ConfigActionTypes.AddLcrProfileParameter:
    case ConfigActionTypes.UpdateLcrProfileParameter:
    case ConfigActionTypes.SwitchLcrProfileParameter:
    case ConfigActionTypes.DelLcrProfileParameter:
    case ConfigActionTypes.AddLcrProfile:
    case ConfigActionTypes.DelLcrProfile:
    case ConfigActionTypes.UpdateLcrProfile: {
      return {...state,
        lcr: {
          ...state.lcr,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotLcrError: {
      return {
        ...state,
        lcr: {
          ...state.lcr,
          errorMessage: action.payload.error || null,
        },
      };
    }

    // case ConfigActionTypes.StoreSwitchLcrProfile:
    case ConfigActionTypes.StoreGetLcr: {
      const settings = action.payload.response.data['settings'] || {};
      const  profiles = action.payload.response.data['profiles'] || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          lcr: {...state.lcr, exists: action.payload.response.exists}
        };
      }

      const lcr = state.lcr || <Ilcr>{};

      return {
        ...state,
        lcr: {
          ...lcr,
          settings: {...settings},
          profiles: {...profiles},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }
    case ConfigActionTypes.StoreAddLcrProfile:
    case ConfigActionTypes.StoreUpdateLcrProfile: {
      const data = action.payload.response.data || {};
      if (!data.id) {
        return {...state};
      }

      const lcr = state.lcr || <Ilcr>{};

      return {
        ...state,
        lcr: {
          ...lcr,
          profiles: {...lcr.profiles, [data.id]: data},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelLcrParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.lcr.settings[id]) {
        return {...state};
      }

      return {
        ...state,
        lcr: {
          ...state.lcr, settings: removeEntity(state.lcr.settings, id),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchLcrParameter:
    case ConfigActionTypes.StoreUpdateLcrParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        lcr: <Ilcr>{
          ...state.lcr, settings: upsertEntity(state.lcr.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewLcrParameter: {
      return {
        ...state,
        lcr: {
          ...state.lcr, settings: appendDraft(state.lcr.settings),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewLcrParameter: {
      return {
        ...state,
        lcr: {
          ...state.lcr, settings: dropDraft(state.lcr.settings, action.payload.index),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddLcrParameter: {
      const data = action.payload.response.data || {};
      return {
        ...state,
        lcr: <Ilcr>{
          ...state.lcr,
          settings: commitDraft(state.lcr.settings, data, action.payload.index),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreAddLcrProfileParameter: {
      const data = action.payload.response.data || {};
      const parentId = data?.parent?.id || 0;
      const profile = state.lcr.profiles[parentId];
      if (!profile) {
        return {...state};
      }
      return {
        ...state,
        lcr: <Ilcr>{
          ...state.lcr,
          profiles: updateEntityParameters(
            state.lcr.profiles,
            parentId,
            parameters => commitDraft(parameters, data, action.payload.index),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StorePasteLcrProfileParameters: {
      const fromId = action.payload.from_id;
      const toId = action.payload.to_id;
      if (
        !fromId || !toId || !state.lcr.profiles[fromId] || !state.lcr.profiles[toId]
      ) {
        return {
          ...state
        };
      }

      return {
        ...state,
        lcr: {
          ...state.lcr,
          profiles: updateEntityParameters(
            state.lcr.profiles,
            toId,
            parameters => appendSavedEntitiesAsDrafts(
              parameters,
              state.lcr.profiles[fromId].parameters,
            ),
          ),
        }
      };
    }

    case ConfigActionTypes.StoreDelLcrProfileParameter: {
      const data = action.payload.response.data || {};
      const parentId = data?.parent?.id || 0;
      const profile = state.lcr.profiles[parentId];
      if (!profile) {
        return {...state};
      }

      return {
        ...state,
        lcr: <Ilcr>{
          ...state.lcr,
          profiles: updateEntityParameters(
            state.lcr.profiles,
            parentId,
            parameters => removeEntity(parameters, data.id),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreGetLcrProfileParameters: {
      const data = action.payload.response.data;
      const parentId = getParentId(data);
      if (parentId === 0) {
        return {...state};
      }
      const profile = state.lcr.profiles[parentId];
      if (!profile) {
        return {...state};
      }

      return {
        ...state,
        lcr: <Ilcr>{
          ...state.lcr,
          profiles: updateEntityParameters(
            state.lcr.profiles,
            parentId,
            parameters => ({...parameters, ...data}),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchLcrProfileParameter:
    case ConfigActionTypes.StoreUpdateLcrProfileParameter: {
      const data = action.payload.response.data;
      const parentId = getParentId(data);
      if (parentId === 0) {
        return {...state};
      }
      const profile = state.lcr.profiles[parentId];
      if (!profile) {
        return {...state};
      }

      return {
        ...state,
        lcr: <Ilcr>{
          ...state.lcr,
          profiles: updateEntityParameters(
            state.lcr.profiles,
            parentId,
            parameters => upsertEntity(parameters, data),
          ),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewLcrProfileParameter: {
      const id = action.payload.id;
      const profile = state.lcr.profiles[id];
      if (!profile) {
        return {...state};
      }
      return {
        ...state,
        lcr: {
          ...state.lcr,
          profiles: updateEntityParameters(state.lcr.profiles, id, appendDraft),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewLcrProfileParameter: {
      const profile = state.lcr.profiles[action.payload.id];
      if (!profile) {
        return {...state};
      }
      return {
        ...state,
        lcr: {
          ...state.lcr,
          profiles: updateEntityParameters(
            state.lcr.profiles,
            action.payload.id,
            parameters => dropDraft(parameters, action.payload.index),
          ),
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDelLcrProfile: {
      const data = action.payload.response.data;
      const profile = state.lcr.profiles[data.id];
      if (!profile) {
        return {...state};
      }

      const {[data.id]: toDel, ...rest} = state.lcr.profiles;

      return {
        ...state,
        lcr: {
          ...state.lcr, profiles: {...rest},
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}
