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

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function Composer({ id, receive }: { id: string; receive: ChatFeed['receive'] }) {
  const [text, setText] = useState('');
  const [send, { isLoading, error, reset }] = useSendChatMutation();
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const valid = /[^\s\p{Cf}]/u.test(text);
  return (
    <form className="space-y-2 border-t border-white/10 pt-3.5" onSubmit={async event => {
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
      <label className="block text-xs font-bold text-slate-200" htmlFor="chat-text">Message</label>
      <div className="flex flex-wrap gap-2">
        <input
          id="chat-text"
          ref={input}
          value={text}
          required
          maxLength={500}
          readOnly={isLoading}
          onChange={event => { setText(event.target.value); if (error) reset(); }}
          className="glass-input min-w-0 flex-1 basis-40"
          placeholder="Share your thoughts…"
          aria-describedby="chat-help"
        />
        <button className="glass-primary-btn shrink-0" disabled={!valid || isLoading}>
          {isLoading ? 'Sending…' : 'Send'}
        </button>
      </div>
      <p id="chat-help" className="text-[11px] text-slate-300/70">Keep it respectful · {text.length}/500</p>
      {error && <p role="alert" className="text-xs text-rose-200">{chatError('status' in error ? error.status : undefined)}</p>}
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
    <section className="glass-panel flex min-w-0 flex-col space-y-4" aria-labelledby="chat-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 id="chat-title" className="text-base font-extrabold tracking-tight text-white">Fan chat</h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
            <span className="size-1.5 rounded-full bg-[#34d399]" aria-hidden="true" />
            Live room
          </span>
        </div>
        {before && (
          <button className="glass-secondary-btn" disabled={older === 'loading'} onClick={loadOlder}>
            {older === 'error' ? 'Retry older messages' : older === 'loading' ? 'Loading…' : 'Load older messages'}
          </button>
        )}
      </div>
      {state === 'loading' && <p role="status" className="text-xs text-slate-300">Loading chat…</p>}
      {state === 'error' && <button className="glass-secondary-btn" onClick={sync}>Retry chat history</button>}
      {state === 'ready' && !messages.length && <p className="py-6 text-center text-xs text-slate-300/75">No messages yet. Be the first to cheer!</p>}
      <div
        ref={log}
        role="log"
        aria-label="Match messages"
        tabIndex={0}
        className="glass-scroll max-h-[26rem] space-y-2.5 overflow-y-auto rounded-lg pr-1 focus-visible:outline-2"
        onScroll={event => {
          const node = event.currentTarget;
          follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 32;
          if (follow.current) setUnread(false);
        }}
      >
        {messages.map(item => (
          <article key={item.id} className="rounded-xl border border-white/8 bg-white/5 p-3 wrap-anywhere">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <strong className="font-bold text-[#34d399]">{item.sender.name}</strong>
              <time className="text-[11px] text-slate-300/70" dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()}>
                {time.format(new Date(item.createdAt))}
              </time>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-100">{item.text}</p>
          </article>
        ))}
      </div>
      {unread && (
        <button
          className="glass-secondary-btn"
          onClick={() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }}
        >
          View new messages
        </button>
      )}
      {fan && <Composer id={id} receive={receive} />}
    </section>
  );
}
