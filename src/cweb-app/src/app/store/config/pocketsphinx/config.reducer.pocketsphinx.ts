
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.pocketsphinx';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetPocketsphinx:
    case ConfigActionTypes.UpdatePocketsphinxParameter:
    case ConfigActionTypes.SwitchPocketsphinxParameter:
    case ConfigActionTypes.AddPocketsphinxParameter:
    case ConfigActionTypes.DelPocketsphinxParameter: {
      return {...state,
        pocketsphinx: {
          ...state.pocketsphinx,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotPocketsphinxError: {
      return {
        ...state,
        pocketsphinx: {
          ...state.pocketsphinx,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetPocketsphinx: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          pocketsphinx: {...state.pocketsphinx, exists: action.payload.response.exists}
        };
      }

      if (!state.pocketsphinx) {
        state = {...state, pocketsphinx: <IsimpleModule>{}};
      }

      return {
        ...state,
        pocketsphinx: {
          ...state.pocketsphinx,
          settings: {...state.pocketsphinx.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelPocketsphinxParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.pocketsphinx.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.pocketsphinx.settings, id);

      return {
        ...state,
        pocketsphinx: {
          ...state.pocketsphinx, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchPocketsphinxParameter:
    case ConfigActionTypes.StoreUpdatePocketsphinxParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        pocketsphinx: <IsimpleModule>{
          ...state.pocketsphinx, settings: upsertEntity(state.pocketsphinx.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewPocketsphinxParameter: {
      const settings = appendDraft(state.pocketsphinx.settings);

      return {
        ...state,
        pocketsphinx: {
          ...state.pocketsphinx, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewPocketsphinxParameter: {
      const settings = dropDraft(state.pocketsphinx.settings, action.payload.index);

      return {
        ...state,
        pocketsphinx: {
          ...state.pocketsphinx, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddPocketsphinxParameter: {
      const data = action.payload.response.data;
      const settings = commitDraft(state.pocketsphinx.settings, data, action.payload.index);

      return {
        ...state,
        pocketsphinx: <IsimpleModule>{
          ...state.pocketsphinx, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

