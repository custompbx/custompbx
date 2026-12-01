import {All, SettingsActionTypes} from '../settings/settings.actions';

export interface State {
  settings: object;
}

export const initialState: State = {
  settings: {},
};

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case SettingsActionTypes.StoreSaveWebSettings:
    case SettingsActionTypes.StoreGetWebSettings:
      return {
        settings: action.payload.response['web_settings'] || {},
      };
    default:
      return state;
  }
}
