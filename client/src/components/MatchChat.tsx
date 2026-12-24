import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { useSelector } from 'react-redux';
import { nanoid } from '@reduxjs/toolkit';
import type { RootState } from '../app/store';
import { useLazyChatHistoryQuery, useSendChatMutation } from '../services/chatApi';
import { chatError, mergeMessages, recoverHistory, type ChatMessage } from '../services/chatHistory';

export interface ChatFeed {
  receive: (message: ChatMessage) => void;
  sync: () => void;
}

const control = 'min-h-11 rounded-xl border px-4 font-semibold disabled:opacity-50 focus-visible:outline-2';
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function Composer({ id, receive }: { id: string; receive: ChatFeed['receive'] }) {
  const [text, setText] = useState('');
  const [send, { isLoading, error, reset }] = useSendChatMutation();
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const valid = /[^\s\p{Cf}]/u.test(text);
  return (
    <form className="space-y-2" onSubmit={async event => {
      event.preventDefault();
      if (!valid || sending.current) return;
      sending.current = true;
      try {
        const result = await send({ id, text: text.trim() });
        if (result.data) {
          receive(result.data.message);
          setText('');
        }
      } finally {
        sending.current = false;
        input.current?.focus();
      }
    }}>
      <label className="font-semibold" htmlFor="chat-text">Message</label>
      <div className="flex flex-wrap gap-2">
        <input id="chat-text" ref={input} value={text} required maxLength={500} readOnly={isLoading}
          onChange={event => { setText(event.target.value); if (error) reset(); }}
          className="min-h-11 min-w-0 flex-1 basis-40 rounded-xl border border-slate-400 px-3 focus-visible:outline-2"
          placeholder="Share your thoughts" aria-describedby="chat-help" />
        <button className={control + ' bg-emerald-500/15'} disabled={!valid || isLoading}>
          {isLoading ? 'Sending…' : 'Send'}
        </button>
      </div>
      <p id="chat-help" className="text-xs">Keep it respectful · {text.length}/500</p>
      {error && <p role="alert">{chatError('status' in error ? error.status : undefined)}</p>}
    </form>
  );
}

export default function MatchChat({ id, ref }: { id: string; ref: Ref<ChatFeed> }) {
  const fan = useSelector((state: RootState) => state.auth.user?.role === 'fan');
  const [load] = useLazyChatHistoryQuery();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [before, setBefore] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [older, setOlder] = useState<'idle' | 'loading' | 'error'>('idle');
  const newest = useRef<string | null | undefined>(undefined);
  const revision = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [unread, setUnread] = useState(false);
  const previousLast = useRef<string | undefined>(undefined);

  function receive(message: ChatMessage) {
    if (message.matchId === id) setMessages(items => mergeMessages(id, items, [message]));
  }

  async function sync() {
    const current = ++revision.current;
    const syncId = nanoid();
    const previous = newest.current;
    try {
      const result = await recoverHistory(async cursor => {
        if (current !== revision.current) throw new Error('Chat changed');
        return load({ id, before: cursor, syncId }).unwrap();
      }, previous);
      if (current !== revision.current) return;
      if (previous === undefined) setBefore(result.nextCursor);
      newest.current = result.newest;
      setMessages(items => mergeMessages(id, items, result.messages));
      setState('ready');
    } catch {
      if (current === revision.current) setState('error');
    }
  }

  useImperativeHandle(ref, () => ({ receive, sync }));
  useEffect(() => {
    // The initial room acknowledgement normally starts history. Keep HTTP
    // history available when the live connection cannot be established.
    const initial = revision.current;
    const fallback = window.setTimeout(() => {
      if (revision.current === initial) void sync();
    }, 1500);
    return () => { revision.current++; window.clearTimeout(fallback); };
  }, [id]);

  async function loadOlder() {
    if (!before || older === 'loading') return;
    setOlder('loading');
    try {
      const page = await load({ id, before }).unwrap();
      setMessages(items => mergeMessages(id, items, page.messages));
      setBefore(page.nextCursor);
      setOlder('idle');
    } catch {
      setOlder('error');
    }
  }

  useLayoutEffect(() => {
    const node = log.current;
    const last = messages.at(-1)?.id;
    if (node && previousLast.current !== last) {
      if (follow.current) node.scrollTop = node.scrollHeight;
      else setUnread(true);
    }
    previousLast.current = last;
  }, [messages]);

  return (
    <section className="panel min-w-0 space-y-4" aria-labelledby="chat-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="chat-title" className="text-xl font-bold">Fan chat</h2>
        {before && <button className={control} disabled={older === 'loading'} onClick={loadOlder}>
          {older === 'error' ? 'Retry older messages' : older === 'loading' ? 'Loading…' : 'Load older messages'}
        </button>}
      </div>
      {state === 'loading' && <p role="status">Loading chat…</p>}
      {state === 'error' && <button className={control} onClick={sync}>Retry chat history</button>}
      {state === 'ready' && !messages.length && <p>No messages yet.</p>}
      <div ref={log} role="log" aria-label="Match messages" tabIndex={0}
        className="max-h-80 space-y-3 overflow-y-auto rounded-lg focus-visible:outline-2"
        onScroll={event => {
          const node = event.currentTarget;
          follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 32;
          if (follow.current) setUnread(false);
        }}>
        {messages.map(item => (
          <article key={item.id} className="rounded-xl bg-slate-500/5 p-3 wrap-anywhere">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <strong>{item.sender.name}</strong>
              <time className="text-xs" dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()}>
                {time.format(new Date(item.createdAt))}
              </time>
            </div>
            <p className="whitespace-pre-wrap">{item.text}</p>
          </article>
        ))}
      </div>
      {unread && <button className={control} onClick={() => {
        if (log.current) log.current.scrollTop = log.current.scrollHeight;
      }}>View new messages</button>}
      {fan && <Composer id={id} receive={receive} />}
    </section>
  );
}
