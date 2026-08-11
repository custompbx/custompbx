
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.event_multicast';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetEventMulticast:
    case ConfigActionTypes.UpdateEventMulticastParameter:
    case ConfigActionTypes.SwitchEventMulticastParameter:
    case ConfigActionTypes.AddEventMulticastParameter:
    case ConfigActionTypes.DelEventMulticastParameter: {
      return {...state,
        event_multicast: {
          ...state.event_multicast,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotEventMulticastError: {
      return {
        ...state,
        event_multicast: {
          ...state.event_multicast,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetEventMulticast: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          event_multicast: {...state.event_multicast, exists: action.payload.response.exists}
        };
      }

      if (!state.event_multicast) {
        state = {...state, event_multicast: <IsimpleModule>{}};
      }

      return {
        ...state,
        event_multicast: {
          ...state.event_multicast,
          settings: {...state.event_multicast.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelEventMulticastParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.event_multicast.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.event_multicast.settings, id);

      return {
        ...state,
        event_multicast: {
          ...state.event_multicast, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchEventMulticastParameter:
    case ConfigActionTypes.StoreUpdateEventMulticastParameter: {
      const data = action.payload.response.data;

      return {
        ...state,
        event_multicast: <IsimpleModule>{
          ...state.event_multicast, settings: upsertEntity(state.event_multicast.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewEventMulticastParameter: {
      const settings = appendDraft(state.event_multicast.settings);

      return {
        ...state,
        event_multicast: {
          ...state.event_multicast, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewEventMulticastParameter: {
      const settings = dropDraft(state.event_multicast.settings, action.payload.index);

      return {
        ...state,
        event_multicast: {
          ...state.event_multicast, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddEventMulticastParameter: {
      const data = action.payload.response.data;
      const settings = commitDraft(state.event_multicast.settings, data, action.payload.index);

      return {
        ...state,
        event_multicast: <IsimpleModule>{
          ...state.event_multicast, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

