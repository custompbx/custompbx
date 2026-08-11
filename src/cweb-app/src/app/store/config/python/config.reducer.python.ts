
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.python';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetPython:
    case ConfigActionTypes.UpdatePythonParameter:
    case ConfigActionTypes.SwitchPythonParameter:
    case ConfigActionTypes.AddPythonParameter:
    case ConfigActionTypes.DelPythonParameter: {
      return {...state,
        python: {
          ...state.python,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotPythonError: {
      return {
        ...state,
        python: {
          ...state.python,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetPython: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          python: {...state.python, exists: action.payload.response.exists}
        };
      }

      if (!state.python) {
        state = {...state, python: <IsimpleModule>{}};
      }

      return {
        ...state,
        python: {
          ...state.python,
          settings: {...state.python.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelPythonParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.python.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.python.settings, id);

      return {
        ...state,
        python: {
          ...state.python, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchPythonParameter:
    case ConfigActionTypes.StoreUpdatePythonParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        python: <IsimpleModule>{
          ...state.python, settings: upsertEntity(state.python.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewPythonParameter: {
      const settings = appendDraft(state.python.settings);

      return {
        ...state,
        python: {
          ...state.python, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewPythonParameter: {
      const settings = dropDraft(state.python.settings, action.payload.index);

      return {
        ...state,
        python: {
          ...state.python, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddPythonParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.python.settings, data, action.payload.index);

      return {
        ...state,
        python: <IsimpleModule>{
          ...state.python, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

