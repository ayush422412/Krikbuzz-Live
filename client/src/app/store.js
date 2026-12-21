import { configureStore } from '@reduxjs/toolkit';
import exampleReducer from '../features/example/exampleSlice.js';

export const store = configureStore({
  reducer: { example: exampleReducer },
});
