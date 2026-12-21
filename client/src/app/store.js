import { configureStore } from '@reduxjs/toolkit';
import exampleReducer from '../features/example/exampleSlice.js';
import { baseApi } from '../services/baseApi.js';

export const store = configureStore({
  reducer: {
    example: exampleReducer,
    [baseApi.reducerPath]: baseApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(baseApi.middleware),
});
