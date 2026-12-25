import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { store } from '../src/app/store';
import { useLiveMatch } from '../src/hooks/useLiveMatch';
import MatchAI from '../src/components/MatchAI';
import BallFeed from '../src/components/BallFeed';
import type { Delivery, Scoreboard } from '../src/services/matchApi';
import '../src/styles.css';

function Fixture({ id }: { id: string }) {
  const { connection, commentary } = useLiveMatch(id, 3, id === 'demo' ? id : undefined);
  const board = {
    match: { _id: id, currentInnings: 1, teamA: { name: 'Alpha' } },
    innings: { status: id === 'demo' ? 'COMPLETED' : 'IN_PROGRESS', legalBalls: 3 },
  } as Scoreboard;
  const balls = [1, 2, 3].map(seq => ({ matchId: id, seq, over: 1, ballInOver: seq,
    bowler: 'Lee', batsman: 'Alex', extras: {}, totalRuns: 2 } as Delivery));
  return <>{connection}<MatchAI board={board} />
    <BallFeed id={id} ref={commentary} balls={balls} failed={false} /></>;
}

const root = createRoot(document.getElementById('root')!);
const open = (id: string) => root.render(<Provider store={store}><Fixture key={id} id={id} /></Provider>);
const text = () => document.body.innerText;
async function waitFor(value: string) {
  for (let i = 0; i < 150; i++) {
    if (text().includes(value)) return;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  throw new Error(value);
}
async function verify() {
  open('demo');
  await waitFor('Connected');
  await waitFor('Call 1');
  await waitFor('Preparing');
  await fetch('/publish');
  await waitFor('Call 2');
  await waitFor('Overview');
  if (document.querySelectorAll('article li').length !== 3 || text().includes('Foreign')) throw new Error('isolation');
  document.querySelector<HTMLButtonElement>('form button')!.click();
  await new Promise(resolve => setTimeout(resolve, 50));
  if (document.activeElement?.id !== 'question') throw new Error('focus');
  document.querySelector('form')!.requestSubmit();
  await waitFor('Ground');
  await fetch('/cut');
  await waitFor('Call 3');
  if (text().split('Call 2').length !== 2 || document.documentElement.scrollWidth > innerWidth) throw new Error('layout');
  open('other');
  await new Promise(resolve => setTimeout(resolve, 300));
  if (/Call |Overview|Ground/.test(text())) throw new Error('switch');
}
if (import.meta.env.VITE_API_BASE_URL === '/api' && location.hostname === '127.0.0.1') {
  verify().then(() => fetch('/result/pass'), error => fetch('/result/' + encodeURIComponent(error.message)));
}
