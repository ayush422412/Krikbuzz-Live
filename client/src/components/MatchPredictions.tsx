import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../app/store';
import type { Delivery, Scoreboard } from '../services/matchApi';
import { buckets, predictionApi, type Bucket, type Position } from '../services/predictionApi';

const button = 'min-h-11 rounded-xl border px-4 font-semibold disabled:opacity-50 focus-visible:outline-2';

function UpcomingPick({ position }: { position: Position }) {
  const [bucket, choose] = useState<Bucket>();
  const query = predictionApi.useOwnPredictionQuery(position, { refetchOnMountOrArgChange: true });
  const [submit, result] = predictionApi.usePredictMutation();
  const saved = result.data?.prediction ?? query.currentData?.prediction;
  const conflict = result.error && 'status' in result.error && result.error.status === 409;
  return (
    <div className="space-y-3">
      <p>Innings {position.innings} · Over {position.over} · {conflict && !saved ? 'Unavailable' : 'Open'}</p>
      {saved ? <p role="status">Prediction saved · <strong>{saved.bucket}</strong> runs</p>
        : query.isError ? <button className={button} onClick={query.refetch}>Retry loading pick</button>
        : !query.currentData ? <p role="status">Checking your pick…</p>
        : <form onSubmit={event => {
          event.preventDefault();
          if (bucket && !result.isLoading && !conflict) void submit({ ...position, bucket });
        }}>
          <fieldset disabled={result.isLoading || !!conflict}>
            <legend>How many runs will this over add?</legend>
            <div className="my-3 grid grid-cols-3 gap-2">
              {buckets.map(value => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-xl border has-checked:border-emerald-600 has-checked:bg-emerald-500/15 focus-within:outline-2">
                  <input type="radio" name="bucket" value={value} checked={bucket === value}
                    onChange={() => choose(value)} required className="accent-emerald-700" />
                  {value}
                </label>
              ))}
            </div>
            <button disabled={!bucket} className={button + ' w-full bg-emerald-500/15'}>
              {result.isLoading ? 'Saving…' : 'Submit prediction'}
            </button>
          </fieldset>
          {result.isError && <p role="alert">{conflict ? 'This over has started or you already submitted a pick.'
            : 'status' in result.error && result.error.status === 400
              ? 'Invalid prediction. Refresh the match and check the over.'
              : 'Could not save your prediction. Check your connection and retry.'}</p>}
        </form>}
    </div>
  );
}

function RecentPick({ position, finished }: { position: Position; finished: boolean }) {
  const dispatch = useDispatch<AppDispatch>();
  const { currentData, isError, refetch } = predictionApi.useOwnPredictionQuery(position, {
    refetchOnMountOrArgChange: true,
  });
  const pick = currentData?.prediction;
  useEffect(() => {
    if (!finished || pick?.status !== 'pending') return;
    const timer = window.setInterval(async () => {
      const { data } = await refetch();
      if (data?.prediction?.status === 'scored') {
        dispatch(predictionApi.util.invalidateTags([{ type: 'Rankings', id: position.id }]));
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [dispatch, finished, pick?.status, position.id, refetch]);

  if (isError) return <button className={button} onClick={refetch}>Retry over {position.over}</button>;
  if (!pick) return null;
  return (
    <p role="status" className="border-t border-slate-400/40 pt-3 text-sm">
      Innings {position.innings} · Over {position.over} · {pick.bucket} runs · <strong>
        {pick.status === 'scored' ? 'Scored · ' + pick.points + ' pts' : 'Locked'}
      </strong>
    </p>
  );
}

function Rankings({ id, closedSeq, live }: { id: string; closedSeq: number; live: boolean }) {
  const [page, setPage] = useState(1);
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  const { currentData, refetch, isError } = predictionApi.useRankingsQuery({ id, page }, {
    refetchOnMountOrArgChange: true, pollingInterval: live ? 30000 : 0,
  });
  // Scoring runs after the ball broadcast. Allow the worker time to settle the over.
  useEffect(() => {
    if (!closedSeq) return;
    const timer = window.setTimeout(refetch, 1800);
    return () => window.clearTimeout(timer);
  }, [closedSeq, refetch]);

  return (
    <section className="panel min-w-0 flex-1 space-y-3">
      <h2 className="text-xl font-bold">Match leaderboard</h2>
      {isError ? <button className={button} onClick={refetch}>Retry loading rankings</button>
        : !currentData ? <p role="status">Loading rankings…</p>
        : !currentData.leaderboard.length ? <p>No scored predictions yet.</p>
        : <table className="w-full text-right text-xs sm:text-sm">
          <thead><tr><th className="text-left">Rank</th><th className="text-left">Fan</th>
            <th>Exact</th><th>Scored</th><th>Pts</th></tr></thead>
          <tbody>{currentData.leaderboard.map(row => (
            <tr key={row.userId} className={row.userId === userId ? 'bg-emerald-500/15' : ''}>
              <td className="py-3 text-left"><strong className={row.rank <= 3 ? 'rounded-full bg-amber-300 px-2 py-1 text-slate-950' : ''}>{row.rank}</strong></td>
              <th className="max-w-28 text-left wrap-anywhere">{row.name}{row.userId === userId && ' (you)'}</th>
              <td>{row.exactPredictions}</td><td>{row.predictionsScored}</td><td className="font-bold">{row.points}</td>
            </tr>
          ))}</tbody>
        </table>}
      {(page > 1 || (currentData?.pagination.totalPages ?? 0) > 1) &&
        <div className="flex flex-wrap items-center justify-between gap-1">
          <button className={button} disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          Page {page}
          <button className={button} disabled={!currentData || page >= currentData.pagination.totalPages}
            onClick={() => setPage(page + 1)}>Next</button>
        </div>}
    </section>
  );
}

function predictionWindow(id: string, board: Scoreboard, balls: Delivery[]) {
  const { match, innings } = board;
  const number = match.currentInnings;
  const latest = balls.at(-1);
  const current = latest && latest.inningsId === innings?._id ? latest : undefined;
  const over = (current?.over ?? 0) + 1;
  const ended = match.status === 'COMPLETED' || innings?.status === 'COMPLETED';
  const betweenInnings = number > 1 && !board.recentDeliveries.length && !current;
  const inSync = (!latest || current || betweenInnings) && (!innings || innings.inningsNumber === number) &&
    (board.recentDeliveries.at(-1)?.seq ?? 0) <= (latest?.seq ?? 0);
  const open = !ended && inSync && (innings?.ballsRemaining == null ||
    (over - 1) * 6 < innings.legalBalls + innings.ballsRemaining);

  // Keep the current and most recently finished over visible across innings changes.
  const recent = [];
  let closedSeq = 0;
  let previous: Delivery | undefined;
  let index = betweenInnings ? number - 1 : number;
  for (let i = balls.length - 1; i >= 0 && recent.length < 2; i--) {
    const ball = balls[i];
    if (previous?.inningsId === ball.inningsId && previous.over === ball.over) continue;
    if (previous && previous.inningsId !== ball.inningsId) index--;
    const finished = !!previous || ended || index < number || (ball.isLegalDelivery && ball.ballInOver === 6);
    if (finished && !closedSeq) closedSeq = ball.seq;
    if (index > 0 && inSync) recent.push({ position: { id, innings: index, over: ball.over }, finished });
    previous = ball;
  }
  return { number, over, open, inSync, recent, closedSeq };
}

export default function MatchPredictions({ id, board, balls }: {
  id: string; board: Scoreboard; balls: Delivery[];
}) {
  const fan = useSelector((state: RootState) => state.auth.user?.role === 'fan');
  const { number, over, open, inSync, recent, closedSeq } = predictionWindow(id, board, balls);
  return (
    <div className="flex flex-col items-stretch gap-4 lg:flex-row">
      {fan && <section className="panel flex-1 space-y-3">
        <h2 className="text-xl font-bold">Predict the over</h2>
        {open ? <UpcomingPick key={number + ':' + over} position={{ id, innings: number, over }} />
          : <p>{inSync ? 'No open over in this innings.' : 'Updating prediction window…'}</p>}
        {recent.map(item => <RecentPick key={item.position.innings + ':' + item.position.over} {...item} />)}
      </section>}
      <Rankings id={id} closedSeq={closedSeq} live={board.match.status === 'LIVE'} />
    </div>
  );
}
