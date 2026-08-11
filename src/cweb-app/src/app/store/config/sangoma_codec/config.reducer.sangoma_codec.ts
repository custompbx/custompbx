
import {initialState, State, IsimpleModule} from '../config.state.struct';
import {All, ConfigActionTypes} from './config.actions.sangoma_codec';
import {appendDraft, commitDraft, dropDraft, removeEntity, upsertEntity} from '../config.reducer.helpers';

export function reducer(state = initialState, action: All): State {
  switch (action.type) {
    case ConfigActionTypes.GetSangomaCodec:
    case ConfigActionTypes.UpdateSangomaCodecParameter:
    case ConfigActionTypes.SwitchSangomaCodecParameter:
    case ConfigActionTypes.AddSangomaCodecParameter:
    case ConfigActionTypes.DelSangomaCodecParameter: {
      return {...state,
        sangoma_codec: {
          ...state.sangoma_codec,
          errorMessage: null,
        }};
    }

    case ConfigActionTypes.StoreGotSangomaCodecError: {
      return {
        ...state,
        sangoma_codec: {
          ...state.sangoma_codec,
          errorMessage: action.payload.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreGetSangomaCodec: {
      const settings = action.payload.response.data || {};
      if (action.payload.response.exists === false) {
        return {
          ...state,
          sangoma_codec: {...state.sangoma_codec, exists: action.payload.response.exists}
        };
      }

      if (!state.sangoma_codec) {
        state = {...state, sangoma_codec: <IsimpleModule>{}};
      }

      return {
        ...state,
        sangoma_codec: {
          ...state.sangoma_codec,
          settings: {...state.sangoma_codec.settings, ...settings},
          exists: action.payload.response.exists,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreDelSangomaCodecParameter: {
      const id = action.payload.response.data?.id || 0;
      if (!state.sangoma_codec.settings[id]) {
        return {...state};
      }

      const settings = removeEntity(state.sangoma_codec.settings, id);

      return {
        ...state,
        sangoma_codec: {
          ...state.sangoma_codec, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreSwitchSangomaCodecParameter:
    case ConfigActionTypes.StoreUpdateSangomaCodecParameter: {
      const data = action.payload.response.data;

      return {
        ...state,
        sangoma_codec: <IsimpleModule>{
          ...state.sangoma_codec, settings: upsertEntity(state.sangoma_codec.settings, data),
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    case ConfigActionTypes.StoreNewSangomaCodecParameter: {
      const settings = appendDraft(state.sangoma_codec.settings);

      return {
        ...state,
        sangoma_codec: {
          ...state.sangoma_codec, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreDropNewSangomaCodecParameter: {
      const settings = dropDraft(state.sangoma_codec.settings, action.payload.index);

      return {
        ...state,
        sangoma_codec: {
          ...state.sangoma_codec, settings,
          errorMessage: null,
        },
      };
    }

    case ConfigActionTypes.StoreAddSangomaCodecParameter: {
      const data = action.payload.response.data;
      const settings = commitDraft(state.sangoma_codec.settings, data, action.payload.index);

      return {
        ...state,
        sangoma_codec: <IsimpleModule>{
          ...state.sangoma_codec, settings,
          errorMessage: action.payload.response.error || null,
        },
      };
    }

    default: {
      return null;
    }
  }
}

