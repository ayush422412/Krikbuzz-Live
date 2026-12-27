import { useEffect, useState, type ReactNode } from 'react';
import { useSelector } from 'react-redux';
import { skipToken } from '@reduxjs/toolkit/query';
import type { RootState } from '../app/store';
import type { Delivery, Scoreboard } from '../services/matchApi';
import { buckets, predictionApi, type Bucket, type Position } from '../services/predictionApi';

const button = 'glass-secondary-btn';

function UpcomingPick({ position }: { position: Position }) {
  const [bucket, choose] = useState<Bucket>();
  const query = predictionApi.useOwnPredictionQuery(position, { refetchOnMountOrArgChange: true });
  const [submit, result] = predictionApi.usePredictMutation();
  const saved = result.data?.prediction ?? query.currentData?.prediction;
  const conflict = result.error && 'status' in result.error && result.error.status === 409;
  return (
    <div className="space-y-3">
      <p className="text-xs font-medium text-slate-300/80">
        Innings {position.innings} · Over {position.over} · {conflict && !saved ? 'Unavailable' : 'Open'}
      </p>
      {saved ? (
        <p role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-2.5 text-sm text-emerald-100">
          Prediction saved · <strong className="text-[#4ade80]">{saved.bucket}</strong> runs
        </p>
      ) : query.isError ? (
        <button className={button} onClick={query.refetch}>Retry loading pick</button>
      ) : !query.currentData ? (
        <p role="status" className="text-xs text-slate-300">Checking your pick…</p>
      ) : (
        <form onSubmit={event => {
          event.preventDefault();
          if (bucket && !result.isLoading && !conflict) void submit({ ...position, bucket });
        }}>
          <fieldset disabled={result.isLoading || !!conflict}>
            <legend className="text-xs text-slate-200/90">How many runs will this over add?</legend>
            <div className="my-3 grid grid-cols-3 gap-2">
              {buckets.map(value => (
                <label
                  key={value}
                  className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 text-xs font-bold text-slate-100 transition hover:bg-white/10 has-checked:border-[#34d399] has-checked:bg-emerald-500/20 has-checked:text-white focus-within:outline-2"
                >
                  <input
                    type="radio"
                    name="bucket"
                    value={value}
                    checked={bucket === value}
                    onChange={() => choose(value)}
                    required
                    className="accent-[#10b981]"
                  />
                  {value}
                </label>
              ))}
            </div>
            <button disabled={!bucket} className="glass-primary-btn w-full justify-center">
              {result.isLoading ? 'Saving…' : 'Submit prediction'}
            </button>
          </fieldset>
          {result.isError && (
            <p role="alert" className="mt-2 text-xs text-rose-200">
              {conflict ? 'This over has started or you already submitted a pick.'
                : 'status' in result.error && result.error.status === 400
                  ? 'Invalid prediction. Refresh the match and check the over.'
                  : 'Could not save your prediction. Check your connection and retry.'}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

function RecentPick({ position, finished }: { position: Position; finished: boolean }) {
  const cached = predictionApi.endpoints.ownPrediction.useQueryState(position);
  const { currentData, isError, refetch } = predictionApi.useOwnPredictionQuery(position, {
    refetchOnMountOrArgChange: true,
    skipPollingIfUnfocused: true, pollingInterval: finished && cached.currentData?.prediction?.status === 'pending' ? 3000 : 0,
  });
  const pick = currentData?.prediction;

  if (isError) return <button className={button} onClick={refetch}>Retry over {position.over}</button>;
  if (!pick) return null;
  return (
    <p role="status" className="border-t border-white/10 pt-3 text-xs text-slate-200">
      Innings {position.innings} · Over {position.over} · {pick.bucket} runs ·{' '}
      <strong className="text-[#4ade80]">
        {pick.status === 'scored' ? 'Scored · ' + pick.points + ' pts' : 'Locked'}
      </strong>
    </p>
  );
}

function RankMedal({ rank }: { rank: number }) {
  if (rank > 3) {
    return <span className="inline-flex w-8 justify-center text-sm font-bold text-slate-300 tabular-nums">{rank}</span>;
  }
  const palette =
    rank === 1
      ? { ring: '#facc15', fill: '#eab308', dark: '#a16207', ribbon: '#d97706', text: '#422006' }
      : rank === 2
        ? { ring: '#e2e8f0', fill: '#cbd5e1', dark: '#64748b', ribbon: '#94a3b8', text: '#1e293b' }
        : { ring: '#fdba74', fill: '#d97706', dark: '#78350f', ribbon: '#b45309', text: '#451a03' };

  return (
    <svg width="32" height="34" viewBox="0 0 32 34" aria-label={`Rank ${rank}`} className="shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.4)]">
      <path d="M11 21 8 32l8-4 8 4-3-11" fill={palette.ribbon} opacity="0.95" />
      <circle cx="16" cy="14" r="10.5" fill={palette.fill} stroke={palette.ring} strokeWidth="2" />
      <circle cx="16" cy="14" r="7.5" fill="none" stroke={palette.dark} strokeWidth="1" opacity="0.45" />
      <text x="16" y="18" textAnchor="middle" fontSize="11" fontWeight="800" fill={palette.text}>
        {rank}
      </text>
    </svg>
  );
}

const avatarPalette = [
  'from-emerald-400 to-teal-600',
  'from-sky-400 to-indigo-600',
  'from-amber-400 to-orange-600',
  'from-rose-400 to-pink-600',
  'from-violet-400 to-purple-600',
];

function fanAvatar(name: string, index: number) {
  const letters = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? '').join('') || '?';
  const gradient = avatarPalette[index % avatarPalette.length];
  return (
    <span className={`grid size-8 shrink-0 place-items-center rounded-full border border-white/25 bg-gradient-to-br text-xs font-extrabold text-white shadow-inner ${gradient}`}>
      {letters}
    </span>
  );
}

export function Rankings({ id, closed, live, glass = false, scopeControl }: {
  id?: string;
  closed?: Position;
  live: boolean;
  glass?: boolean;
  scopeControl?: ReactNode;
}) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const user = useSelector((state: RootState) => state.auth.user);
  const lastPick = predictionApi.endpoints.ownPrediction.useQueryState(
    user?.role === 'fan' && closed ? closed : skipToken,
  );
  const status = lastPick.isError ? undefined : lastPick.currentData?.prediction?.status;
  const { currentData, refetch, isError } = predictionApi.useRankingsQuery({ id, page }, {
    refetchOnMountOrArgChange: true, skipPollingIfUnfocused: true, pollingInterval: live ? 30000 : 0,
  });
  // Fans with a pending pick already poll for settlement. Other viewers
  // have no settlement signal, so allow the worker time after the last ball.
  useEffect(() => {
    if (!closed?.over || status === 'pending') return;
    const timer = window.setTimeout(refetch, status === 'scored' ? 0 : 1800);
    return () => window.clearTimeout(timer);
  }, [closed?.innings, closed?.over, status, refetch]);

  if (glass) {
    const term = search.trim().toLowerCase();
    const rows = (currentData?.leaderboard ?? []).filter(row =>
      !term || row.name.toLowerCase().includes(term),
    );
    return (
      <section className="glass-lb-card w-full" aria-labelledby="fan-rankings-heading">
        <div className="flex flex-col gap-3 border-b border-white/12 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <h2 id="fan-rankings-heading" className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
            Fan rankings
          </h2>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="relative block flex-1 sm:w-48 sm:flex-none">
              <span className="sr-only">Search fans</span>
              <svg
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-300/70"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search fans"
                className="glass-lb-search"
              />
            </label>
            {scopeControl}
          </div>
        </div>

        <div className="px-4 py-4 sm:px-7 sm:py-5">
          {isError ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p role="alert" className="text-sm text-rose-200">Couldn’t load the rankings right now.</p>
              <button type="button" className="glass-lb-btn" onClick={refetch}>Retry loading rankings</button>
            </div>
          ) : !currentData ? (
            <div role="status" className="space-y-3 py-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-[58px] animate-pulse rounded-xl bg-white/8" />
              ))}
            </div>
          ) : !rows.length ? (
            <div className="py-12 text-center text-sm text-slate-200/80">
              {term ? `No fans matching “${search.trim()}” on this page.` : 'No scored predictions yet.'}
            </div>
          ) : (
            <>
              {/* Mobile-first card list (< 640px) — zero horizontal scrolling */}
              <ul className="space-y-2.5 sm:hidden">
                {rows.map((row, idx) => {
                  const isSelf = row.userId === user?.id;
                  return (
                    <li
                      key={row.userId}
                      className={
                        'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ' +
                        (isSelf
                          ? 'border-[#4ade80]/80 bg-emerald-500/20 shadow-[0_0_16px_rgba(52,211,153,0.2)]'
                          : 'border-white/10 bg-white/5')
                      }
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex w-7 shrink-0 justify-center">
                          <RankMedal rank={row.rank} />
                        </div>
                        {fanAvatar(row.name, idx)}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-white">{row.name}</span>
                            {isSelf && (
                              <span className="shrink-0 rounded-full bg-[#4ade80] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#082214]">
                                You
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-300/75 tabular-nums">
                            {row.exactPredictions} exact · {row.predictionsScored} scored
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <span className="block text-base font-extrabold leading-none text-white">{row.points}</span>
                        <span className="text-[10px] font-bold uppercase text-emerald-200/80">pts</span>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Tablet & Desktop structured table (640px+) */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[560px] table-fixed border-separate border-spacing-y-2 text-left text-sm">
                  <colgroup>
                    <col className="w-[74px]" />
                    <col />
                    <col className="w-[120px]" />
                    <col className="w-[110px]" />
                    <col className="w-[112px]" />
                  </colgroup>
                  <thead>
                    <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-300/75">
                      <th className="whitespace-nowrap px-3.5 pb-1.5 font-semibold">Rank</th>
                      <th className="whitespace-nowrap px-3 pb-1.5 font-semibold">Fan</th>
                      <th className="whitespace-nowrap px-3 pb-1.5 text-right font-semibold">Exact Picks</th>
                      <th className="whitespace-nowrap px-3 pb-1.5 text-right font-semibold">Scored</th>
                      <th className="whitespace-nowrap px-4 pb-1.5 text-right font-semibold">Total Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, idx) => {
                      const isSelf = row.userId === user?.id;
                      return (
                        <tr
                          key={row.userId}
                          className={'glass-lb-row ' + (isSelf ? 'glass-lb-row-self' : '')}
                        >
                          <td className="h-[60px] rounded-l-xl px-3.5 align-middle">
                            <div className="flex w-8 items-center justify-center">
                              <RankMedal rank={row.rank} />
                            </div>
                          </td>
                          <th className="h-[60px] px-3 align-middle font-semibold text-white">
                            <div className="flex min-w-0 items-center gap-3">
                              {fanAvatar(row.name, idx)}
                              <span className="truncate">{row.name}</span>
                              {isSelf && (
                                <span className="shrink-0 rounded-full bg-[#4ade80] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#082214]">
                                  You
                                </span>
                              )}
                            </div>
                          </th>
                          <td className="h-[60px] px-3 text-right align-middle font-semibold text-slate-100 tabular-nums">
                            {row.exactPredictions}
                          </td>
                          <td className="h-[60px] px-3 text-right align-middle font-semibold text-slate-100 tabular-nums">
                            {row.predictionsScored}
                          </td>
                          <td className="h-[60px] rounded-r-xl px-4 text-right align-middle tabular-nums">
                            <span className="inline-flex items-center justify-end gap-1.5 font-extrabold text-white">
                              <span className="text-base leading-none">{row.points}</span>
                              <span className={'rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ' + (isSelf ? 'bg-white/20 text-emerald-100' : 'bg-white/8 text-slate-300/80')}>
                                pts
                              </span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {(page > 1 || (currentData?.pagination.totalPages ?? 0) > 1) && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-slate-200">
              <button type="button" className="glass-lb-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>
                ← Previous
              </button>
              <span className="font-semibold">
                Page {page}{currentData?.pagination.totalPages ? ` of ${currentData.pagination.totalPages}` : ''}
              </span>
              <button
                type="button"
                className="glass-lb-btn"
                disabled={!currentData || page >= currentData.pagination.totalPages}
                onClick={() => setPage(page + 1)}
              >
                Next →
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="glass-panel min-w-0 flex-1 space-y-3">
      <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-white">
        {id && <span aria-hidden="true">🏆</span>}
        <span>{id ? 'Match leaderboard' : 'Fan rankings'}</span>
      </h2>
      {isError ? <button className={button} onClick={refetch}>Retry loading rankings</button>
        : !currentData ? <p role="status" className="text-xs text-slate-300">Loading rankings…</p>
        : !currentData.leaderboard.length ? <p className="text-xs text-slate-300/80">No scored predictions yet. Make your first prediction above!</p>
        : <table className="w-full text-right text-xs">
          <thead>
            <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-300/75">
              <th className="pb-2 text-left">Rank</th>
              <th className="pb-2 text-left">Fan</th>
              <th className="pb-2">Exact</th>
              <th className="pb-2">Scored</th>
              <th className="pb-2">Pts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/8">
            {currentData.leaderboard.map(row => (
              <tr key={row.userId} className={row.userId === user?.id ? 'bg-emerald-500/15 text-emerald-100' : 'text-slate-200'}>
                <td className="py-2.5 text-left">
                  <strong className={row.rank <= 3 ? 'rounded-full bg-amber-300 px-2 py-0.5 text-slate-950' : ''}>
                    {row.rank}
                  </strong>
                </td>
                <th className="max-w-28 py-2.5 text-left font-semibold text-white wrap-anywhere">
                  {row.name}{row.userId === user?.id && ' (you)'}
                </th>
                <td className="py-2.5 tabular-nums">{row.exactPredictions}</td>
                <td className="py-2.5 tabular-nums">{row.predictionsScored}</td>
                <td className="py-2.5 font-extrabold text-white tabular-nums">{row.points}</td>
              </tr>
            ))}
          </tbody>
        </table>}
      {(page > 1 || (currentData?.pagination.totalPages ?? 0) > 1) && (
        <div className="flex flex-wrap items-center justify-between gap-1 border-t border-white/10 pt-3 text-xs text-slate-200">
          <button className={button} disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page}</span>
          <button className={button} disabled={!currentData || page >= currentData.pagination.totalPages}
            onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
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
  let previous: Delivery | undefined;
  let index = betweenInnings ? number - 1 : number;
  for (let i = balls.length - 1; inSync && i >= 0 && recent.length < 2; i--) {
    const ball = balls[i];
    if (previous?.inningsId === ball.inningsId && previous.over === ball.over) continue;
    if (previous && previous.inningsId !== ball.inningsId) index--;
    const finished = !!previous || ended || index < number || (ball.isLegalDelivery && ball.ballInOver === 6);
    if (index < 1) break;
    recent.push({ position: { id, innings: index, over: ball.over }, finished });
    previous = ball;
  }
  return { number, over, open, inSync, recent };
}

export default function MatchPredictions({ id, board, balls, showLeaderboard = true }: {
  id: string; board: Scoreboard; balls: Delivery[]; showLeaderboard?: boolean;
}) {
  const fan = useSelector((state: RootState) => state.auth.user?.role === 'fan');
  const { number, over, open, inSync, recent } = predictionWindow(id, board, balls);
  return (
    <div className="flex flex-col items-stretch gap-5">
      {fan && (
        <section className="glass-panel flex-1 space-y-3">
          <h2 className="text-base font-extrabold tracking-tight text-white">Predict the over</h2>
          {open ? (
            <UpcomingPick key={number + ':' + over} position={{ id, innings: number, over }} />
          ) : (
            <p className="text-xs text-slate-300/80">
              {inSync ? 'No open over in this innings.' : 'Updating prediction window…'}
            </p>
          )}
          {recent.map(item => <RecentPick key={item.position.innings + ':' + item.position.over} {...item} />)}
        </section>
      )}
      {showLeaderboard && (
        <Rankings id={id} closed={recent.find(item => item.finished)?.position} live={board.match.status === 'LIVE'} />
      )}
    </div>
  );
}
