import { useImperativeHandle, useState, type Ref } from 'react';
import { aiApi } from '../services/aiApi';
import { addLines, type Commentary } from '../services/matchAI';
import type { Delivery, Extras } from '../services/matchApi';

const pageSize = 12;

function describeExtras(extras: Extras) {
  return Object.entries({
    Wides: extras.wides, 'No-balls': extras.noBalls, Byes: extras.byes,
    'Leg-byes': extras.legByes, Penalties: extras.penaltyRuns,
  }).filter(([, runs]) => runs > 0).map(([label, runs]) => label + ' ' + runs).join(' · ');
}

function DeliveryRow({ ball, latest, line }: { ball: Delivery; latest: boolean; line?: Commentary }) {
  const extras = describeExtras(ball.extras);
  const boundary = ball.runs === 4 || ball.runs === 6;
  const colour = ball.wicket ? 'bg-rose-100 text-rose-900'
    : boundary ? 'bg-emerald-100 text-emerald-900'
    : extras ? 'bg-amber-100 text-amber-900'
    : 'bg-slate-100 text-slate-800';

  return (
    <li className="grid gap-2 py-4 sm:grid-cols-[9rem_1fr] sm:gap-5">
      <div className="text-sm tabular-nums">
        <p className="font-semibold">Over {ball.over} · Ball {ball.ballInOver}</p>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          #{ball.seq}{latest && ' · Latest'}
        </p>
      </div>
      <div>
        <p className="font-semibold">{ball.bowler} to {ball.batsman}</p>
        {line && line.matchId === ball.matchId && line.deliverySeq === ball.seq && (
          <p className="mt-2 text-sm leading-relaxed wrap-anywhere">
            <strong className="text-emerald-800 dark:text-lime-300">AI commentary · </strong>{line.text}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className={'rounded-lg px-2 py-1 font-bold ' + colour}>
            {ball.wicket && 'Wicket · '}
            {!ball.wicket && !ball.totalRuns ? 'Dot ball' : ball.totalRuns + (ball.totalRuns === 1 ? ' run' : ' runs')}
          </span>
          {boundary && <strong>{ball.runs === 6 ? 'Six' : 'Four'}</strong>}
          {extras && <span className="rounded-lg bg-amber-100 px-2 py-1 text-amber-900">{extras}</span>}
        </div>
        {ball.wicket && (
          <p className="mt-2 text-sm font-semibold text-rose-800 dark:text-rose-300">
            {ball.dismissedPlayer} · {ball.dismissalType?.replaceAll('_', ' ')}
          </p>
        )}
      </div>
    </li>
  );
}

export default function BallFeed({ balls, failed, id, ref }: {
  balls?: Delivery[]; failed: boolean; id?: string; ref: Ref<(line: Commentary) => void>;
}) {
  const history = aiApi.useCommentaryQuery(id ?? '', { skip: !id, refetchOnMountOrArgChange: true });
  // Keep live arrivals visible even while the initial paginated read is in flight.
  const [live, setLive] = useState<Record<number, Commentary>>({});
  useImperativeHandle(ref, () => line => {
    if (id && line.matchId === id) setLive(old => old[line.deliverySeq] ? old : addLines(id, { ...old }, [line]));
  }, [id]);
  const [limit, setLimit] = useState(pageSize);
  return (
    <section className="panel" aria-labelledby="feed-title">
      <h2 id="feed-title" className="text-lg font-bold">Ball by ball</h2>
      {history.isLoading && <p role="status">Loading commentary…</p>}
      {history.isError && <button className="min-h-11 underline" onClick={() => history.refetch()}>Retry commentary</button>}
      {failed && <p role="alert">Couldn’t update delivery history. Use Retry above.</p>}
      {!failed && !balls?.length && <p role="status">{balls ? 'No deliveries yet.' : 'Loading deliveries…'}</p>}
      {balls && (
        <ol className="divide-y divide-slate-200 dark:divide-slate-700">
          {balls.slice(-limit).reverse().map((ball, index) => (
            <DeliveryRow key={ball.seq} ball={ball} latest={index === 0}
              line={live[ball.seq] ?? history.currentData?.[ball.seq]} />
          ))}
        </ol>
      )}
      {balls && balls.length > limit && (
        <button className="min-h-11 rounded-xl border border-slate-400 px-4 font-semibold"
          onClick={() => setLimit(count => count + pageSize)}>Show older deliveries</button>
      )}
    </section>
  );
}
