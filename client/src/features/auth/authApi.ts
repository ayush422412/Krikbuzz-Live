import { baseApi } from '../../services/baseApi';
import { session } from './session';

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'fan' | 'admin';
}

interface Credentials {
  email: string;
  password: string;
}

interface Signup extends Credentials {
  name: string;
}

interface AuthResponse {
  token: string;
  user: User;
}

// Only the public profile reaches the RTK Query cache.
function startSession({ token, user }: AuthResponse) {
  session.save(token);
  return user;
}

const authApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    login: build.mutation<User, Credentials>({
      query: (body) => ({ url: 'auth/login', method: 'POST', body }),
      transformResponse: startSession,
    }),
    signup: build.mutation<User, Signup>({
      query: (body) => ({ url: 'auth/signup', method: 'POST', body }),
      transformResponse: startSession,
    }),
    currentUser: build.query<User, void>({
      query: () => 'auth/me',
    }),
  }),
});

export const { useLoginMutation, useSignupMutation, useCurrentUserQuery } = authApi;
