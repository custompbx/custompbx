
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.sndfile';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetSndfile:
    case ConfigActionTypes.UpdateSndfileParameter:
    case ConfigActionTypes.SwitchSndfileParameter:
    case ConfigActionTypes.AddSndfileParameter:
    case ConfigActionTypes.DelSndfileParameter: {
      return {...state,
        sndfile: {
          ...state.sndfile,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotSndfileError: {
      return {
        ...state,
        sndfile: {
          ...state.sndfile,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetSndfile: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          sndfile: {...state.sndfile, exists: action.payload.response.exists}
        };
      }

      if (!state.sndfile) {
        state = {...state, sndfile: <IsimpleModule>{}};
      }

      return {
        ...state,
        sndfile: {
          ...state.sndfile,
          settings: {...state.sndfile.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelSndfileParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.sndfile.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.sndfile.settings, id);

      return {
        ...state,
        sndfile: {
          ...state.sndfile, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchSndfileParameter:
    case ConfigActionTypes.StoreUpdateSndfileParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        sndfile: <IsimpleModule>{
          ...state.sndfile, settings: upsertEntity(state.sndfile.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewSndfileParameter: {
      const settings = appendDraft(state.sndfile.settings);

      return {
        ...state,
        sndfile: {
          ...state.sndfile, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewSndfileParameter: {
      const settings = dropDraft(state.sndfile.settings, action.payload.index);

      return {
        ...state,
        sndfile: {
          ...state.sndfile, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddSndfileParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.sndfile.settings, data, action.payload.index);

      return {
        ...state,
        sndfile: <IsimpleModule>{
          ...state.sndfile, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

