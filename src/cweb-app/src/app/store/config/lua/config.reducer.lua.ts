
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.lua';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetLua:
    case ConfigActionTypes.UpdateLuaParameter:
    case ConfigActionTypes.SwitchLuaParameter:
    case ConfigActionTypes.AddLuaParameter:
    case ConfigActionTypes.DelLuaParameter: {
      return {...state,
        lua: {
          ...state.lua,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotLuaError: {
      return {
        ...state,
        lua: {
          ...state.lua,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetLua: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          lua: {...state.lua, exists: action.payload.response.exists}
        };
      }

      if (!state.lua) {
        state = {...state, lua: <IsimpleModule>{}};
      }

      return {
        ...state,
        lua: {
          ...state.lua,
          settings: {...state.lua.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelLuaParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.lua.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.lua.settings, id);

      return {
        ...state,
        lua: {
          ...state.lua, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchLuaParameter:
    case ConfigActionTypes.StoreUpdateLuaParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        lua: <IsimpleModule>{
          ...state.lua, settings: upsertEntity(state.lua.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewLuaParameter: {
      const settings = appendDraft(state.lua.settings);

      return {
        ...state,
        lua: {
          ...state.lua, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewLuaParameter: {
      const settings = dropDraft(state.lua.settings, action.payload.index);

      return {
        ...state,
        lua: {
          ...state.lua, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddLuaParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.lua.settings, data, action.payload.index);

      return {
        ...state,
        lua: <IsimpleModule>{
          ...state.lua, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

