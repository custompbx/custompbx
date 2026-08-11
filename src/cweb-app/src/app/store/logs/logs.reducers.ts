import {All, LogsActionTypes } from './logs.actions';

export interface State {
  logsData: Array<object>;
  errorMessage: string | null;
}

export const initialState: State = {
  logsData: [],
  errorMessage: '',
};

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case LogsActionTypes.GetLogs: {
      return {...state, errorMessage: null};
    }

    case LogsActionTypes.StoreGotLogsError: {
        return {
          ...state,
          errorMessage: action.payload.error,
        };
    }

    case LogsActionTypes.StoreGetLogs: {
      return {
        ...state,
        logsData: action.payload.response.logs || [],
        errorMessage: null,
      };
    }

    default: {
    return state;
  }
  }
}
