import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import authReducer from '../features/auth/authSlice';
import exampleReducer from '../features/example/exampleSlice';
import { baseApi } from '../services/baseApi';

export const store = configureStore({
  // Mutation action metadata can contain form inputs.
  devTools: false,
  reducer: {
    auth: authReducer,
    example: exampleReducer,
    [baseApi.reducerPath]: baseApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(baseApi.middleware),
});

const unsubscribe = setupListeners(store.dispatch);
if (import.meta.hot) import.meta.hot.dispose(unsubscribe);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
