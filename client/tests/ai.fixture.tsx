import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { store } from '../src/app/store';
import { useLiveMatch } from '../src/hooks/useLiveMatch';
import MatchAI from '../src/components/MatchAI';
import WicketAlerts from '../src/components/WicketAlerts';
import { setUser } from '../src/features/auth/authSlice';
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
  return <>{connection}<WicketAlerts matchId={id} /><MatchAI board={board} />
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
  let permissions = 0, subscriptions = 0, starts = 0, stops = 0;
  let speech = '';
  let device: { endpoint: string; toJSON(): object } | null = null;
  const fake = (object: object, name: string, value: unknown) =>
    Object.defineProperty(object, name, { configurable: true, value });
  fake(window, 'Notification', {
    permission: 'default', requestPermission: async () => ++permissions === 1 ? 'denied' : 'granted',
  });
  fake(PushManager.prototype, 'getSubscription', async () => device);
  fake(PushManager.prototype, 'subscribe', async () => {
    subscriptions++;
    device = { endpoint: 'https://example.org/test', toJSON() { return { endpoint: this.endpoint }; } };
    return device;
  });
  class Mic {
    onerror!: (event: object) => void;
    onresult!: (event: object) => void;
    start() {
      starts++;
      if (starts === 1) this.onerror({ error: 'not-allowed' });
      if (starts === 2) this.onresult({ results: [[{ transcript: 'Where?' }]] });
    }
    abort() { stops++; }
  }
  fake(window, 'SpeechRecognition', Mic);
  fake(window, 'speechSynthesis', {
    speak: (line: SpeechSynthesisUtterance) => { speech = line.text; },
    cancel: () => { speech = ''; },
  });
  const fan = { id: 'viewer', name: 'Viewer', email: 'viewer@example.org', role: 'fan' as const };
  store.dispatch(setUser(fan));
  const click = async (label: string) => {
    for (let i = 0; i < 80; i++) {
      const button = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes(label) && !el.disabled);
      if (button) {
        button.click();
        await new Promise(resolve => setTimeout(resolve, 60));
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    throw new Error(label);
  };
  open('demo');
  await waitFor('Connected');
  // The first subscription check must recover when installation finishes later.
  await waitFor('Checking…');
  await navigator.serviceWorker.register('/dev-alerts.js', { type: 'module' });
  await navigator.serviceWorker.ready;
  if ((await caches.keys()).some(name => name.startsWith('krikbuzz-shell-'))) throw new Error('dev cache');
  if (permissions || starts || subscriptions) throw new Error('automatic permission');
  const subscribe = 'Subscribe to wicket alerts';
  await click(subscribe);
  await waitFor('Permission denied');
  if (subscriptions) throw new Error('denial');
  store.dispatch(setUser({ ...fan, role: 'admin' }));
  await new Promise(resolve => setTimeout(resolve, 80));
  if (text().includes(subscribe)) throw new Error('role');
  store.dispatch(setUser(fan));
  await click(subscribe);
  await waitFor('Couldn’t update');
  await click(subscribe);
  await waitFor('Subscribed');
  await click('Unsubscribe');
  await waitFor('Unsubscribed');
  if (subscriptions !== 1) throw new Error('device reuse');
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
  document.querySelector('form')!.requestSubmit();
  await waitFor('Ground');
  if (document.querySelector<HTMLInputElement>('#question')!.value ||
      text().split('Where is the match being played?').length !== 2) throw new Error('duplicate question');
  await click('Use microphone');
  await waitFor('Microphone access denied');
  await click('Use microphone');
  const field = document.querySelector<HTMLInputElement>('#question')!;
  if (field.value !== 'Where?') throw new Error('transcript');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'Where is the match being played?');
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await click('Ask');
  await waitFor('Ground');
  if (speech) throw new Error('automatic speech');
  await click('Speak answer');
  if (String(speech) !== 'Ground') throw new Error('speech');
  await click('Stop speaking');
  if (speech) throw new Error('cancel speech');
  await click('Use microphone');
  await click('Cancel listening');
  await click('Use microphone');
  await fetch('/cut');
  await waitFor('Call 3');
  if (document.querySelectorAll('#ask-heading').length !== 1 ||
      text().split('Answer · Ground').length !== 2) throw new Error('duplicate answer after reconnect');
  if (text().split('Call 2').length !== 2 || document.documentElement.scrollWidth > innerWidth) throw new Error('layout');
  fake(window, 'SpeechRecognition', undefined);
  fake(window, 'webkitSpeechRecognition', undefined);
  Reflect.deleteProperty(window, 'PushManager');
  open('other');
  await waitFor('Voice input unavailable');
  await waitFor('aren’t supported');
  if (stops !== 3) throw new Error('cleanup');
  await new Promise(resolve => setTimeout(resolve, 300));
  if (/Call |Overview|Ground/.test(text())) throw new Error('switch');
}
if (import.meta.env.VITE_API_BASE_URL === '/api' && location.hostname === '127.0.0.1') {
  verify().then(() => fetch('/result/pass'), error => fetch('/result/' + encodeURIComponent(error.message)));
}
