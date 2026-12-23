import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { session } from '../features/auth/session';

export const  baseApi = createApi({
  reducerPath: 'api',
  baseQuery: fetchBaseQuery({
    baseUrl: import.meta.env.VITE_API_BASE_URL,
    prepareHeaders(headers, { endpoint }) {
      const token = session.read();
      if (token && endpoint !== 'signup' && endpoint !== 'login') {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return headers;
    },
  }),
  endpoints: () => ({}),
});
