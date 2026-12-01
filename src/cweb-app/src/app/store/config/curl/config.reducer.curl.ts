
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.curl';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetCurl:
    case ConfigActionTypes.UpdateCurlParameter:
    case ConfigActionTypes.SwitchCurlParameter:
    case ConfigActionTypes.AddCurlParameter:
    case ConfigActionTypes.DelCurlParameter: {
      return {...state,
        curl: {
          ...state.curl,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotCurlError: {
      return {
        ...state,
        curl: {
          ...state.curl,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetCurl: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          curl: {...state.curl, exists: action.payload.response.exists}
        };
      }

      if (!state.curl) {
        state = {...state, curl: <IsimpleModule>{}};
      }

      return {
        ...state,
        curl: {
          ...state.curl,
          settings: {...state.curl.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelCurlParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.curl.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.curl.settings, id);

      return {
        ...state,
        curl: {
          ...state.curl, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchCurlParameter:
    case ConfigActionTypes.StoreUpdateCurlParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        curl: <IsimpleModule>{
          ...state.curl, settings: upsertEntity(state.curl.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewCurlParameter: {
      const settings = appendDraft(state.curl.settings);

      return {
        ...state,
        curl: {
          ...state.curl, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewCurlParameter: {
      const settings = dropDraft(state.curl.settings, action.payload.index);

      return {
        ...state,
        curl: {
          ...state.curl, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddCurlParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.curl.settings, data, action.payload.index);

      return {
        ...state,
        curl: <IsimpleModule>{
          ...state.curl, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

