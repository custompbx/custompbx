import {All, FSCLIActionTypes} from './fscli.actions';

export interface State {
  fsCliData: string;
  errorMessage: string | null;
}


export const initialState: State = {
  fsCliData: '',
  errorMessage: '',
};

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case FSCLIActionTypes.UPDATE_FAILURE: {
      return {
        ...state,
      };
    }
    case FSCLIActionTypes.SendFSCLICommand: {
      return {...state, errorMessage: null};
    }

    case FSCLIActionTypes.StoreSendFSCLICommand: {
      if (action.payload.response.error) {
        return {
          ...state,
          errorMessage: action.payload.response.error,
        };
      }
      return {
        ...state,
        fsCliData: action.payload.response.response || '',
        errorMessage: null,
      };
    }

    default: {
    return state;
  }
  }
}
