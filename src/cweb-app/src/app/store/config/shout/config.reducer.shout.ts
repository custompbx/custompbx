
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.shout';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetShout:
    case ConfigActionTypes.UpdateShoutParameter:
    case ConfigActionTypes.SwitchShoutParameter:
    case ConfigActionTypes.AddShoutParameter:
    case ConfigActionTypes.DelShoutParameter: {
      return {...state,
        shout: {
          ...state.shout,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotShoutError: {
      return {
        ...state,
        shout: {
          ...state.shout,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetShout: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          shout: {...state.shout, exists: action.payload.response.exists}
        };
      }

      if (!state.shout) {
        state = {...state, shout: <IsimpleModule>{}};
      }

      return {
        ...state,
        shout: {
          ...state.shout,
          settings: {...state.shout.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelShoutParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.shout.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.shout.settings, id);

      return {
        ...state,
        shout: {
          ...state.shout, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchShoutParameter:
    case ConfigActionTypes.StoreUpdateShoutParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        shout: <IsimpleModule>{
          ...state.shout, settings: upsertEntity(state.shout.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewShoutParameter: {
      const settings = appendDraft(state.shout.settings);

      return {
        ...state,
        shout: {
          ...state.shout, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewShoutParameter: {
      const settings = dropDraft(state.shout.settings, action.payload.index);

      return {
        ...state,
        shout: {
          ...state.shout, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddShoutParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.shout.settings, data, action.payload.index);

      return {
        ...state,
        shout: <IsimpleModule>{
          ...state.shout, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

