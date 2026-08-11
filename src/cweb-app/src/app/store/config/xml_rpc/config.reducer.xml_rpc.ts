
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.xml_rpc';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetXmlRpc:
    case ConfigActionTypes.UpdateXmlRpcParameter:
    case ConfigActionTypes.SwitchXmlRpcParameter:
    case ConfigActionTypes.AddXmlRpcParameter:
    case ConfigActionTypes.DelXmlRpcParameter: {
      return {...state,
        xml_rpc: {
          ...state.xml_rpc,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotXmlRpcError: {
      return {
        ...state,
        xml_rpc: {
          ...state.xml_rpc,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetXmlRpc: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          xml_rpc: {...state.xml_rpc, exists: action.payload.response.exists}
        };
      }

      if (!state.xml_rpc) {
        state = {...state, xml_rpc: <IsimpleModule>{}};
      }

      return {
        ...state,
        xml_rpc: {
          ...state.xml_rpc,
          settings: {...state.xml_rpc.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreDelXmlRpcParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.xml_rpc.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.xml_rpc.settings, id);

      return {
        ...state,
        xml_rpc: {
          ...state.xml_rpc, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreSwitchXmlRpcParameter:
    case ConfigActionTypes.StoreUpdateXmlRpcParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        xml_rpc: <IsimpleModule>{
          ...state.xml_rpc, settings: upsertEntity(state.xml_rpc.settings, data),
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    case ConfigActionTypes.StoreNewXmlRpcParameter: {
      const settings = appendDraft(state.xml_rpc.settings);

      return {
        ...state,
        xml_rpc: {
          ...state.xml_rpc, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewXmlRpcParameter: {
      const settings = dropDraft(state.xml_rpc.settings, action.payload.index);

      return {
        ...state,
        xml_rpc: {
          ...state.xml_rpc, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddXmlRpcParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.xml_rpc.settings, data, action.payload.index);

      return {
        ...state,
        xml_rpc: <IsimpleModule>{
          ...state.xml_rpc, settings,
          errorMessage: action.payload.response.error ||  '',
        },
      };
    }

    default: {
      return null;
    }
  }
}

