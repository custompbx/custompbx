import {createSelector} from '@ngrx/store';
import {selectConversations} from '../app.states';

export const selectConversationMessages = createSelector(selectConversations, state => state.conversations);
export const selectConversationCalls = createSelector(selectConversations, state => state.calls);
export const selectConversationLoadCounter = createSelector(selectConversations, state => state.loadCounter);
export const selectConversationError = createSelector(selectConversations, state => state.errorMessage);
export const selectConversationScrollDown = createSelector(selectConversations, state => state.scrollDown);
export const selectConversationEventData = createSelector(selectConversations, state => state.event?.data);
