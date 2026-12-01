
import {Iitem, initialState, State, IpostLoadModules} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.PostLoadModules';
import {StoreAutoloadModule, ConfigActionTypes as ConfigActionTypesModules} from '../config.actions';

export function reducer(state = initialState, action: (All | StoreAutoloadModule)): State {
  switch (action.type) {
    case ConfigActionTypes.GetPostLoadModules:
    case ConfigActionTypes.UpdatePostLoadModule:
    case ConfigActionTypes.SwitchPostLoadModule:
    case ConfigActionTypes.AddPostLoadModule:
    case ConfigActionTypes.DelPostLoadModule: {
      return {...state,
        post_load_modules: {
          ...state.post_load_modules,
        },
        errorMessage: null};
    }

    case ConfigActionTypes.StoreGotPostLoadModuleError: {
      return {
        ...state,
        post_load_modules: {
          ...state.post_load_modules,
        },
        errorMessage: action.payload.error || null,
      };
    }

    case ConfigActionTypes.StoreGetPostLoadModules: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          post_load_modules: {...state.post_load_modules, exists: action.payload.response.exists}
        };
      }

      if (!state.post_load_modules) {
        state = {...state, post_load_modules: <IpostLoadModules>{}};
      }

      return {
        ...state,
        post_load_modules: {
          ...state.post_load_modules,
          modules: {...state.post_load_modules.modules, ...settings},
          exists: action.payload.response.exists,
        },
        errorMessage: action.payload.response.error ||  '',
      };
    }

    case ConfigActionTypes.StoreDelPostLoadModule: {
      const id = action.payload.response.data?.id || 0;
      if (!state.post_load_modules.modules[id]) {
        return {...state};
      }

      const {[id]: toDel, ...rest} = state.post_load_modules.modules;

      return {
        ...state,
        post_load_modules: {
          ...state.post_load_modules, modules: {...rest},
          newModules: state.post_load_modules.newModules || [],
        },
        errorMessage: action.payload.response.error ||  '',
      };
    }

    case ConfigActionTypesModules.STORE_AUTOLOAD_MODULE:
    case ConfigActionTypes.StoreSwitchPostLoadModule:
    case ConfigActionTypes.StoreUpdatePostLoadModule: {
      const data = action.payload.response.data || {};
      if (!data.id) {
        return {...state};
      }

      return {
        ...state,
        post_load_modules: <IpostLoadModules>{
          ...state.post_load_modules, modules: {...state.post_load_modules.modules, [data.id]: data},
        },
        errorMessage: action.payload.response.error ||  '',
      };
    }

    case ConfigActionTypes.StoreNewPostLoadModule: {
      const rest = [
        ...state.post_load_modules.newModules || [],
        <Iitem>{}
      ];

      return {
        ...state,
        post_load_modules: {
          ...state.post_load_modules, modules: {...state.post_load_modules.modules},
          newModules: rest,
        },
        errorMessage: null,
      };
    }

    case ConfigActionTypes.StoreDropNewPostLoadModule: {
      const rest = [
        ...state.post_load_modules.newModules.slice(0, action.payload.index),
        null,
        ...state.post_load_modules.newModules.slice(action.payload.index + 1)
      ];

      return {
        ...state,
        post_load_modules: {
          ...state.post_load_modules, modules: {...state.post_load_modules.modules},
          newModules: rest,
        },
        errorMessage: null,
      };
    }

    case ConfigActionTypes.StoreAddPostLoadModule: {
      const data = action.payload.response.data || {};
      if (!data.id) {
        return {...state};
      }
      let rest = [...state.post_load_modules.newModules || []];

      if (action.payload.index !== undefined) {
        rest = [
          ...state.post_load_modules.newModules.slice(0, action.payload.index),
          null,
          ...state.post_load_modules.newModules.slice(action.payload.index + 1)
        ];
      }

      return {
        ...state,
        post_load_modules: <IpostLoadModules>{
          ...state.post_load_modules, modules: {...state.post_load_modules.modules, [data.id]: data},
          newModules: rest,
        },
        errorMessage: action.payload.response.error ||  '',
      };
    }

    default: {
      return null;
    }
  }
}

