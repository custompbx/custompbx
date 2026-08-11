import {
  StoreConversationError,
  StoreGetNewConversationMessage,
  GetConversationPrivateMessages,
  StoreGetConversationPrivateMessages,
  StoreCurrentUser,
  StoreGetConversationPrivateCalls,
  GetConversationPrivateCalls,
} from './conversations.actions';

import {Iuser} from '../auth/auth.reducers';
import {mergeEntityList, reconcileValue} from '../entity-state';

export interface State {
  conversations: { [index: number]: Array<Messages> };
  calls: { [index: number]: Array<Messages> };
  loadCounter: number;
  errorMessage: string | null;
  user: Iuser;
  scrollDown: boolean;
  event: {
    type: 'new-call' | null;
    data: any;
  } | null;
}

export interface Messages {
  id: number;
  created_at: string;
  sender_id: {id: number};
  receiver_id: {id: number};
  text: string;
  timestamp: number;
}

export interface Calls {
  id: number;
  created_at: string;
  sender_id: {id: number};
  receiver_id: {id: number};
  duration: number;
}

export const initialState: State = {
  conversations: {},
  calls: {},
  loadCounter: 0,
  errorMessage: '',
  user: {},
  scrollDown: false,
  event: null,
};

const nullEvent = {type: null, data: null};

function conversationTime(message: Partial<Messages>): number | null {
  if (Number.isFinite(message.timestamp)) return Number(message.timestamp);
  const parsed = Date.parse(message.created_at || '');
  return Number.isFinite(parsed) ? parsed : null;
}

function orderConversationItems<T extends Messages>(items: Array<T>): Array<T> {
  if (items.length < 2 || items.some(item => conversationTime(item) === null)) return items;
  const ordered = [...items].sort((left, right) => conversationTime(left)! - conversationTime(right)!);
  return reconcileValue(items, ordered);
}

export function reducer(state: State = initialState, action): State {
  switch (action.type) {
    case GetConversationPrivateMessages.type:
    case GetConversationPrivateCalls.type: {
      return {
        ...state,
        errorMessage: null,
        loadCounter: state.loadCounter + 1,
        scrollDown: false,
        event: nullEvent,
      };
    }

    case StoreConversationError.type: {
      return {
        ...state,
        errorMessage: action.payload.error || null,
        loadCounter: Math.max(0, state.loadCounter - 1),
        scrollDown: false,
        event: null,
      };
    }
    case StoreCurrentUser.type: {
      const {user} = action.payload;
      return {
        ...state,
        user: reconcileValue(state.user, user),
        scrollDown: true,
        event: nullEvent,
      };
    }

    case StoreGetConversationPrivateMessages.type: {
      const {response, payload} = action.payload;
      const {id} = payload;
      let {data, error} = response;
      if (!Array.isArray(data)) {
        data = [];
      }
      const lastMes = state.conversations[id] || [];
      const isFirst = lastMes.length;
      const messages = payload.up_to_time
        ? mergeEntityList(lastMes, data, 'prepend')
        : reconcileValue(lastMes, mergeEntityList([], data));
      return {
        ...state,
        conversations: messages === lastMes
          ? state.conversations
          : {...state.conversations, [id]: messages},
        errorMessage: error || null,
        loadCounter: Math.max(0, state.loadCounter - 1),
        scrollDown: isFirst === 0,
        event: nullEvent,
      };
    }
    case StoreGetConversationPrivateCalls.type: {
      const {response, payload} = action.payload;
      const {id} = payload;
      let {data, error} = response;
      if (!Array.isArray(data)) {
        data = [];
      }
      const lastMes = state.calls[id] || [];
      const isFirst = lastMes.length;
      const messages = payload.up_to_time
        ? mergeEntityList(lastMes, data, 'prepend')
        : reconcileValue(lastMes, mergeEntityList([], data));
      return {
        ...state,
        calls: messages === lastMes
          ? state.calls
          : {...state.calls, [id]: messages},
        errorMessage: error || null,
        loadCounter: Math.max(0, state.loadCounter - 1),
        scrollDown: isFirst === 0,
        event: nullEvent,
      };
    }

    case StoreGetNewConversationMessage.type: {
      const {response} = action.payload;
      const {data, error} = response;
      if (error) {
        return {
          ...state,
          errorMessage: error || null,
        };
      }
      if (!data || typeof data !== 'object') return state;
      if (!state.user?.id) {
        return state;
      }
      const sid = data.sender_id?.id;
      const rid = data.receiver_id?.id;
      let id = sid;
      if (state.user?.id === sid) {
          id = rid;
      }
      if (!id) return state;

      let conversations = state.conversations;
      let calls = state.calls;
      let event = nullEvent;
      if (data.duration === 0 || data.duration) {
        const peerCalls = orderConversationItems(mergeEntityList(calls[id] || [], [data]));
        calls = peerCalls === calls[id] ? calls : {...calls, [id]: peerCalls};
        event = {type: 'new-call', data: {sid, rid}};
      } else {
        const peerMessages = orderConversationItems(mergeEntityList(conversations[id] || [], [data]));
        conversations = peerMessages === conversations[id]
          ? conversations
          : {...conversations, [id]: peerMessages};
      }

      const changed = conversations !== state.conversations || calls !== state.calls;
      if (!changed) return state;

      return {
        ...state,
        conversations: conversations,
        calls: calls,
        errorMessage: error || null,
        scrollDown: true,
        event: event,
      };
    }

    default: {
      return state;
    }
  }
}
