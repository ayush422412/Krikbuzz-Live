import { configureStore } from '@reduxjs/toolkit';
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

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
