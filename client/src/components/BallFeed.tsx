import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { aiApi } from '../services/aiApi';
import type { Commentary } from '../services/matchAI';
import type { Delivery, Extras } from '../services/matchApi';

const pageSize = 12;

function describeExtras(extras: Extras) {
  return Object.entries({
    Wides: extras.wides, 'No-balls': extras.noBalls, Byes: extras.byes,
    'Leg-byes': extras.legByes, Penalties: extras.penaltyRuns,
  }).filter(([, runs]) => runs > 0).map(([label, runs]) => label + ' ' + runs).join(' · ');
}

function DeliveryRow({ ball, latest, commentary }: { ball: Delivery; latest: boolean; commentary?: Commentary }) {
  const extras = describeExtras(ball.extras);
  const boundary = ball.runs === 4 || ball.runs === 6;
  const colour = ball.wicket
    ? 'border border-rose-400/40 bg-rose-500/20 text-rose-200'
    : boundary
      ? 'border border-emerald-400/40 bg-emerald-500/25 text-emerald-200'
      : extras
        ? 'border border-amber-400/40 bg-amber-500/20 text-amber-200'
        : 'border border-white/15 bg-white/10 text-slate-200';

  return (
    <li className="relative space-y-1.5 py-3.5 pr-24 text-xs">
      <div className="text-sm tabular-nums">
        <p className="font-bold text-white">Over {ball.over} · Ball {ball.ballInOver}</p>
        <p className="sr-only">
          #{ball.seq}{latest && ' · Latest'}
        </p>
      </div>
      <div className="space-y-1">
        <p className="font-medium text-slate-300/90">{ball.bowler} to {ball.batsman}</p>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={'absolute top-3.5 right-0 max-w-22 rounded-full px-2.5 py-1 text-center text-[11px] font-bold ' + colour}>
            {ball.wicket && 'Wicket · '}
            {!ball.wicket && !ball.totalRuns ? 'Dot ball' : ball.totalRuns + (ball.totalRuns === 1 ? ' run' : ' runs')}
          </span>
          {boundary && <strong className="text-[#34d399]">{ball.runs === 6 ? 'Six' : 'Four'}</strong>}
          {extras && <span className="rounded-lg bg-amber-500/20 px-2 py-0.5 text-amber-200">{extras}</span>}
        </div>
        {ball.wicket && (
          <p className="mt-1.5 text-xs font-bold tracking-wide text-rose-300 uppercase">
            {ball.dismissedPlayer} · {ball.dismissalType?.replaceAll('_', ' ')}
          </p>
        )}
        {commentary && <p className="mt-1 text-xs font-semibold text-emerald-200">{commentary.text}</p>}
      </div>
    </li>
  );
}

export default function BallFeed({ balls, failed, id, ref, audioEnabled = false }: {
  balls?: Delivery[]; failed: boolean; id?: string; ref: Ref<(line: Commentary) => void>; audioEnabled?: boolean;
}) {
  const history = aiApi.useCommentaryQuery(id ?? '', { skip: !id, refetchOnMountOrArgChange: true });
  const [live, setLive] = useState<Record<number, Commentary>>({});
  const speech = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  const received = useRef(new Set<number>());
  const pendingSpeech = useRef<{ seq: number; text: string } | null>(null);
  const newestSpeechSeq = useRef(0);
  const speaking = useRef(false);
  useImperativeHandle(ref, () => line => {
    if (!id || line.matchId !== id || received.current.has(line.deliverySeq)) return;
    received.current.add(line.deliverySeq);
    setLive(current => ({ ...current, [line.deliverySeq]: line }));
    if (!audioEnabled || !speech || typeof SpeechSynthesisUtterance === 'undefined'
      || line.deliverySeq <= newestSpeechSeq.current) return;
    newestSpeechSeq.current = line.deliverySeq;
    const speak = (text: string) => {
      speaking.current = true;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-IN';
      utterance.rate = 1.15;
      const voice = speech.getVoices().find(item => item.lang.toLowerCase() === 'en-in');
      if (voice) utterance.voice = voice;
      utterance.onend = utterance.onerror = () => {
        speaking.current = false;
        const next = pendingSpeech.current;
        pendingSpeech.current = null;
        if (next && audioEnabled) speak(next.text);
      };
      speech.speak(utterance);
    };
    if (speaking.current) pendingSpeech.current = { seq: line.deliverySeq, text: line.text };
    else speak(line.text);
  }, [id, audioEnabled, speech]);
  useEffect(() => {
    if (audioEnabled) {
      newestSpeechSeq.current = balls?.at(-1)?.seq ?? 0;
    } else {
      pendingSpeech.current = null;
      speaking.current = false;
      speech?.cancel();
    }
  }, [audioEnabled, speech]);
  useEffect(() => {
    setLive({});
    received.current.clear();
    newestSpeechSeq.current = 0;
  }, [id]);
  useEffect(() => () => speech?.cancel(), [speech]);
  const [limit, setLimit] = useState(pageSize);
  return (
    <section className="glass-panel space-y-3.5" aria-labelledby="feed-title">
      <h2 id="feed-title" className="text-base font-extrabold tracking-tight text-white">Ball-by-ball feed</h2>
      {history.isLoading && <p role="status" className="text-xs text-slate-300">Loading commentary…</p>}
      {history.isError && <button className="glass-secondary-btn" onClick={() => history.refetch()}>Retry commentary</button>}
      {failed && <p role="alert" className="text-xs text-rose-200">Couldn’t update delivery history. Use Retry above.</p>}
      {!failed && !balls?.length && <p role="status" className="text-xs text-slate-300/80">{balls ? 'No deliveries yet.' : 'Loading deliveries…'}</p>}
      {balls && (
        <ol className="glass-scroll max-h-[27rem] divide-y divide-white/10 overflow-y-auto overscroll-contain pr-1.5">
          {balls.slice(-limit).reverse().map((ball, index) => (
            <DeliveryRow key={ball.seq} ball={ball} latest={index === 0}
              commentary={history.currentData?.[ball.seq] ?? live[ball.seq]} />
          ))}
        </ol>
      )}
      {balls && balls.length > limit && (
        <button
          className="glass-secondary-btn w-full"
          onClick={() => setLimit(count => count + pageSize)}
        >
          Show older deliveries
        </button>
      )}
    </section>
  );
}
