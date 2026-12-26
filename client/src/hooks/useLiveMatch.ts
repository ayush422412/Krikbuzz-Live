import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ChatFeed } from '../components/MatchChat';
import { useDispatch, useStore } from 'react-redux';
import { io, type Socket } from 'socket.io-client';
import type { AppDispatch, RootState } from '../app/store';
import { logout } from '../features/auth/authSlice';
import { session } from '../features/auth/session';
import { matchApi, type Delivery } from '../services/matchApi';
import { aiApi } from '../services/aiApi';
import type { Commentary, SummaryReady } from '../services/matchAI';
import { applyLiveScore, type LiveScore } from '../services/liveScore';
import { saveCard } from '../services/scorecards';

interface Cursor { matchId: string; seq: number }
interface Ball extends Cursor {
  innings: LiveScore;
  type: 'ball';
  inningsId: string;
  delivery: Omit<Delivery, 'matchId' | 'inningsId' | 'seq'>;
}
interface Events {
  'commentary:update': (line: Commentary) => void;
  'innings:summary': (event: SummaryReady) => void;
  'chat:message': ChatFeed['receive'];
  ball: (event: Ball) => void;
  'replay:complete': (cursor: Cursor) => void;
}

export function useLiveMatch(id: string, historySeq: number, matchId?: string) {
  const chat = useRef<ChatFeed>(null);
  const commentary = useRef<((line: Commentary) => void) | null>(null);
  const dispatch = useDispatch<AppDispatch>();
  const store = useStore<RootState>();
  const snapshotSeq = useEffectEvent(() => historySeq);
  const [status, setStatus] = useState('Connecting…');

  useEffect(() => {
    if (!matchId) return;
    let processed = snapshotSeq();
    const ready = new Set<number>();
    const latest = () => Math.max(processed, snapshotSeq());
    let socket: Socket<Events>;
    let retry: number | undefined;
    let delay = 1000;
    let dirty = false;
    let saveTimer: number | undefined;
    function saveScorecard() {
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        const select = matchApi.endpoints.scoreboard.select(id);
        const board = select(store.getState() as unknown as Parameters<typeof select>[0]).data;
        if (board && (id === board.match.publicId || id === board.match._id)) void saveCard(board).catch(() => {});
      }, 1000);
    }
    function refresh() {
      dirty = document.hidden;
      if (!dirty) dispatch(matchApi.util.invalidateTags([{ type: 'Scoreboard', id }]));
    }
    function visible() {
      if (dirty && !document.hidden) refresh();
    }

    function close() {
      socket.removeAllListeners();
      socket.disconnect();
    }

    function reconnect() {
      close();
      setStatus('Disconnected · Reconnecting…');
      retry = window.setTimeout(connect, delay);
      delay = Math.min(delay * 2, 15000);
    }

    function connect() {
      setStatus('Connecting…');
      let synced = false;
      socket = io(new URL(import.meta.env.VITE_API_BASE_URL, location.origin).origin, {
        path: '/ws-io', transports: ['websocket'], auth: { token: session.read() },
        query: { matchId, since: latest() }, reconnection: false, forceNew: true,
        autoConnect: false, timeout: 10000,
      });
      socket.on('connect', () => setStatus('Syncing deliveries…'));
      socket.on('connect_error', error => {
        if (error.message === 'Unauthorized') {
          close();
          dispatch(logout());
        } else reconnect();
      });
      socket.on('disconnect', reconnect);
      socket.on('commentary:update', line => {
        if (line.matchId === matchId) commentary.current?.(line);
      });
      socket.on('innings:summary', event => {
        if (event.matchId !== matchId || event.status !== 'completed' || ready.has(event.innings)) return;
        ready.add(event.innings);
        dispatch(aiApi.util.invalidateTags([{ type: 'Summary', id: matchId + ':' + event.innings }]));
      });
      socket.on('chat:message', message => {
        if (message.matchId === matchId) chat.current?.receive(message);
      });
      socket.on('ball', event => {
        const { seq, inningsId, delivery } = event;
        if (event.type !== 'ball' || event.matchId !== matchId || !Number.isSafeInteger(seq)) return;
        const cursor = latest();
        if (seq <= cursor) return;
        if (seq !== cursor + 1) return reconnect();
        dispatch(matchApi.util.updateQueryData('balls', id, history => {
          if ((history.balls.at(-1)?.seq ?? 0) < seq) {
            history.balls.push({ ...delivery, matchId: event.matchId, inningsId, seq });
          }
        }));
        processed = seq;
        if (event.innings?.status === 'COMPLETED') {
          dispatch(matchApi.util.invalidateTags([{ type: 'Matches', id: event.matchId }]));
        }
        if (synced) {
          let applied = false;
          dispatch(matchApi.util.updateQueryData('scoreboard', id, board => {
            applied = applyLiveScore(board, event.innings, { ...delivery, matchId: event.matchId, inningsId, seq });
          }));
          if (applied) saveScorecard();
          if (!applied || event.innings.status === 'COMPLETED') refresh();
        }
      });
      socket.on('replay:complete', cursor => {
        if (cursor.matchId !== matchId || cursor.seq > latest()) return reconnect();
        synced = true;
        delay = 1000;
        setStatus('Connected');
        chat.current?.sync();
        dispatch(aiApi.util.invalidateTags([{ type: 'MatchAI', id: matchId }]));
        refresh();
      });
      socket.connect();
    }

    // A page kept in browser history can be frozen without unmounting React.
    function suspend() {
      window.clearTimeout(retry);
      close();
    }

    function restore(event: PageTransitionEvent) {
      if (event.persisted) connect();
    }

    connect();
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', restore);
    return () => {
      window.clearTimeout(saveTimer);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', restore);
      suspend();
    };
  }, [id, matchId, dispatch, store]);

  return { connection: matchId ? status : null, chat, commentary };
}
