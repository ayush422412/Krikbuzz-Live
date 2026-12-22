import { createSlice, type PayloadAction, type Dispatch } from '@reduxjs/toolkit';
import { baseApi } from '../../services/baseApi';
import type { User } from './authApi';
import { session } from './session';

interface AuthState {
  user: User | null;
  status: 'checking' | 'authenticated' | 'anonymous';
}

const initialState: AuthState = {
  user: null,
  status: session.read() ? 'checking' : 'anonymous',
};

const auth = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setUser(state, action: PayloadAction<User>) {
      state.user = action.payload;
      state.status = 'authenticated';
    },
    clearAuth(state) {
      state.user = null;
      state.status = 'anonymous';
    },
  },
});

export const { setUser, clearAuth } = auth.actions;
export const logout = () => (dispatch: Dispatch) => {
  session.clear();
  dispatch(clearAuth());
  dispatch(baseApi.util.resetApiState());
};

export default auth.reducer;
