
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.erlang_event';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetErlangEvent:
    case ConfigActionTypes.UpdateErlangEventParameter:
    case ConfigActionTypes.SwitchErlangEventParameter:
    case ConfigActionTypes.AddErlangEventParameter:
    case ConfigActionTypes.DelErlangEventParameter: {
      return {...state,
        erlang_event: {
          ...state.erlang_event,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotErlangEventError: {
      return {
        ...state,
        erlang_event: {
          ...state.erlang_event,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetErlangEvent: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          erlang_event: {...state.erlang_event, exists: action.payload.response.exists}
        };
      }

      if (!state.erlang_event) {
        state = {...state, erlang_event: <IsimpleModule>{}};
      }

      return {
        ...state,
        erlang_event: {
          ...state.erlang_event,
          settings: {...state.erlang_event.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelErlangEventParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.erlang_event.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.erlang_event.settings, id);

      return {
        ...state,
        erlang_event: {
          ...state.erlang_event, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchErlangEventParameter:
    case ConfigActionTypes.StoreUpdateErlangEventParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        erlang_event: <IsimpleModule>{
          ...state.erlang_event, settings: upsertEntity(state.erlang_event.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewErlangEventParameter: {
      const settings = appendDraft(state.erlang_event.settings);

      return {
        ...state,
        erlang_event: {
          ...state.erlang_event, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewErlangEventParameter: {
      const settings = dropDraft(state.erlang_event.settings, action.payload.index);

      return {
        ...state,
        erlang_event: {
          ...state.erlang_event, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddErlangEventParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.erlang_event.settings, data, action.payload.index);

      return {
        ...state,
        erlang_event: <IsimpleModule>{
          ...state.erlang_event, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

