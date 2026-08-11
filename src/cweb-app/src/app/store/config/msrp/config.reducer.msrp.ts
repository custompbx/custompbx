
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.msrp';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetMsrp:
    case ConfigActionTypes.UpdateMsrpParameter:
    case ConfigActionTypes.SwitchMsrpParameter:
    case ConfigActionTypes.AddMsrpParameter:
    case ConfigActionTypes.DelMsrpParameter: {
      return {...state,
        msrp: {
          ...state.msrp,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotMsrpError: {
      return {
        ...state,
        msrp: {
          ...state.msrp,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetMsrp: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          msrp: {...state.msrp, exists: action.payload.response.exists}
        };
      }

      if (!state.msrp) {
        state = {...state, msrp: <IsimpleModule>{}};
      }

      return {
        ...state,
        msrp: {
          ...state.msrp,
          settings: {...state.msrp.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelMsrpParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.msrp.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.msrp.settings, id);

      return {
        ...state,
        msrp: {
          ...state.msrp, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchMsrpParameter:
    case ConfigActionTypes.StoreUpdateMsrpParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        msrp: <IsimpleModule>{
          ...state.msrp, settings: upsertEntity(state.msrp.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewMsrpParameter: {
      const settings = appendDraft(state.msrp.settings);

      return {
        ...state,
        msrp: {
          ...state.msrp, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewMsrpParameter: {
      const settings = dropDraft(state.msrp.settings, action.payload.index);

      return {
        ...state,
        msrp: {
          ...state.msrp, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddMsrpParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.msrp.settings, data, action.payload.index);

      return {
        ...state,
        msrp: <IsimpleModule>{
          ...state.msrp, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

