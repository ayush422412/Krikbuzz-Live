import { baseApi } from './baseApi';
import type { ChatMessage, ChatPage } from './chatHistory';

const path = (id: string) => 'matches/' + encodeURIComponent(id) + '/chat';

const chatApi = baseApi.injectEndpoints({
  endpoints: build => ({
    // A reconnect must not reuse an in-flight snapshot from before the room
    // was restored. The sync ID affects only RTK Query's cache key.
    chatHistory: build.query<ChatPage, { id: string; before?: string; syncId?: string }>({
      query: ({ id, before }) => ({ url: path(id), params: { before } }),
      keepUnusedDataFor: 0,
    }),
    sendChat: build.mutation<{ message: ChatMessage }, { id: string; text: string }>({
      query: ({ id, text }) => ({ url: path(id), method: 'POST', body: { text } }),
    }),
  }),
});

export const { useLazyChatHistoryQuery, useSendChatMutation } = chatApi;
