
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.xml_cdr';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetXmlCdr:
    case ConfigActionTypes.UpdateXmlCdrParameter:
    case ConfigActionTypes.SwitchXmlCdrParameter:
    case ConfigActionTypes.AddXmlCdrParameter:
    case ConfigActionTypes.DelXmlCdrParameter: {
      return {...state,
        xml_cdr: {
          ...state.xml_cdr,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotXmlCdrError: {
      return {
        ...state,
        xml_cdr: {
          ...state.xml_cdr,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetXmlCdr: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          xml_cdr: {...state.xml_cdr, exists: action.payload.response.exists}
        };
      }

      if (!state.xml_cdr) {
        state = {...state, xml_cdr: <IsimpleModule>{}};
      }

      return {
        ...state,
        xml_cdr: {
          ...state.xml_cdr,
          settings: {...state.xml_cdr.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelXmlCdrParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.xml_cdr.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.xml_cdr.settings, id);

      return {
        ...state,
        xml_cdr: {
          ...state.xml_cdr, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchXmlCdrParameter:
    case ConfigActionTypes.StoreUpdateXmlCdrParameter: {
      const data = action.payload.response.data || {};

      return {
        ...state,
        xml_cdr: <IsimpleModule>{
          ...state.xml_cdr, settings: upsertEntity(state.xml_cdr.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewXmlCdrParameter: {
      const settings = appendDraft(state.xml_cdr.settings);

      return {
        ...state,
        xml_cdr: {
          ...state.xml_cdr, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewXmlCdrParameter: {
      const settings = dropDraft(state.xml_cdr.settings, action.payload.index);

      return {
        ...state,
        xml_cdr: {
          ...state.xml_cdr, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddXmlCdrParameter: {
      const data = action.payload.response.data || {};
      const settings = commitDraft(state.xml_cdr.settings, data, action.payload.index);

      return {
        ...state,
        xml_cdr: <IsimpleModule>{
          ...state.xml_cdr, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

