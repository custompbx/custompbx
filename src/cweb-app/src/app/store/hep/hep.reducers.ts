import {All, HEPActionTypes} from './hep.actions';
import {IdataItem} from "../../components/svg-seq-diagram/svg-seq-diagram.component";

export interface State {
  hepData: Array<object>;
  hepDetails: Array<IdataItem>;
  settings: object;
  errorMessage: string | null;
}

export const initialState: State = {
  hepData: [],
  hepDetails: [],
  settings: {},
  errorMessage: '',
};

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case HEPActionTypes.GetHEPDetails:
    case HEPActionTypes.GetHEP: {
      return {...state, errorMessage: null};
    }

    case HEPActionTypes.StoreGotHEPError: {
        return {
          ...state,
          errorMessage: action.payload.error,
        };
    }

    case HEPActionTypes.StoreGetHEP: {
      return {
        ...state,
        hepData: action.payload.response.heps || [],
        errorMessage: null,
      };
    }

    case HEPActionTypes.StoreGetHEPDetails: {
      return {
        ...state,
        hepDetails: action.payload.response['hep_details'] || [],
        errorMessage: null,
      };
    }

    default: {
    return state;
  }
  }
}
