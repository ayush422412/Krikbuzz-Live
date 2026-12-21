import type { AppDispatch, RootState } from './app/store';
import { useDispatch, useSelector } from 'react-redux';
import { toggleTheme } from './features/example/exampleSlice';

export default function App() {
  const darkMode = useSelector((state: RootState) => state.example.darkMode);
  const dispatch = useDispatch<AppDispatch>();

  return (
    <main className={darkMode ? 'dark' : ''}>
      <div className="ball" aria-hidden="true" />
      <h1>Krikbuzz <span>Live</span></h1>
      <p>Our cricket match centre is coming soon.</p>
      <button type="button" onClick={() => dispatch(toggleTheme())}>
        Use {darkMode ? 'light' : 'dark'} mode
      </button>
    </main>
  );
}
