
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.perl';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetPerl:
    case ConfigActionTypes.UpdatePerlParameter:
    case ConfigActionTypes.SwitchPerlParameter:
    case ConfigActionTypes.AddPerlParameter:
    case ConfigActionTypes.DelPerlParameter: {
      return {...state,
        perl: {
          ...state.perl,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotPerlError: {
      return {
        ...state,
        perl: {
          ...state.perl,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetPerl: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          perl: {...state.perl, exists: action.payload.response.exists}
        };
      }

      if (!state.perl) {
        state = {...state, perl: <IsimpleModule>{}};
      }

      return {
        ...state,
        perl: {
          ...state.perl,
          settings: {...state.perl.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelPerlParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.perl.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.perl.settings, id);

      return {
        ...state,
        perl: {
          ...state.perl, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchPerlParameter:
    case ConfigActionTypes.StoreUpdatePerlParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        perl: <IsimpleModule>{
          ...state.perl, settings: upsertEntity(state.perl.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewPerlParameter: {
      const settings = appendDraft(state.perl.settings);

      return {
        ...state,
        perl: {
          ...state.perl, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewPerlParameter: {
      const settings = dropDraft(state.perl.settings, action.payload.index);

      return {
        ...state,
        perl: {
          ...state.perl, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddPerlParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.perl.settings, data, action.payload.index);

      return {
        ...state,
        perl: <IsimpleModule>{
          ...state.perl, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

