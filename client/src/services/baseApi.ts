import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { session } from '../features/auth/session';

const request = fetchBaseQuery({
  baseUrl: import.meta.env.VITE_API_BASE_URL,
  prepareHeaders(headers, { endpoint }) {
    const token = session.read();
    if (token && endpoint !== 'signup' && endpoint !== 'login') {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  },
});

export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery(args, api, options) {
    if (api.type === 'mutation' && typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { error: { status: 'CUSTOM_ERROR' as const, error: 'Offline. Reconnect to submit.' } };
    }
    return request(args, api, options);
  },
  endpoints: () => ({}),
});
