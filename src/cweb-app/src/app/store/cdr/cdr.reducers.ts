import {All, CDRActionTypes} from './cdr.actions';
import {All as SettingsAll, SettingsActionTypes} from '../settings/settings.actions';

export interface State {
  cdrData: Array<object>;
  settings: object;
  errorMessage: string | null;
}

export const initialState: State = {
  cdrData: [],
  settings: {},
  errorMessage: '',
};

export function reducer(state = initialState, action: All | SettingsAll): State {
  switch (action.type) {
    case CDRActionTypes.UPDATE_FAILURE: {
      return {
        ...state,
      };
    }

    case SettingsActionTypes.SaveWebSettings:
    case SettingsActionTypes.GetWebSettings:
    case CDRActionTypes.GET_CDR: {
      return {...state, errorMessage: null};
    }

    case SettingsActionTypes.StoreGotWebError:
    case CDRActionTypes.StoreGotCdrError: {
        return {
          ...state,
          errorMessage: action.payload.error,
        };
    }

    case SettingsActionTypes.StoreSaveWebSettings:
    case SettingsActionTypes.StoreGetWebSettings: {
      return {
        ...state,
        settings: action.payload.response['web_settings'] || {},
        errorMessage: null};
    }


    case CDRActionTypes.STORE_GET_CDR: {
      return {
        ...state,
        cdrData: action.payload.response.cdr || [],
        errorMessage: null,
      };
    }

    default: {
    return state;
  }
  }
}
