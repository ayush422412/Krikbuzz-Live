import { useEffect, useState } from 'react';
import { Link, useMatch } from 'react-router';
import Scoreboard from '../components/Scoreboard';
import { savedCards, type SavedCard } from '../services/scorecards';

export default function Offline({ refreshing, failed, retry }: {
  refreshing: boolean; failed: boolean; retry: () => void;
}) {
  const id = useMatch('/matches/:id')?.params.id;
  const [cards, setCards] = useState<SavedCard[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    savedCards().then(rows => { if (active) setCards(rows); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);
  const card = cards?.find(row => row.id === id || row.board.match._id === id);
  const { match } = card?.board ?? {};
  function picture(path?: string) {
    const src = path && card?.pictures[path];
    return src && <img className="size-9 rounded-full" src={src} alt="" />;
  }
  return (
    <div className="shell min-h-svh overflow-x-clip bg-[#071117] text-slate-100">
      <main className="page-width space-y-5 py-6 sm:py-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Saved scorecards</h1>
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/15 p-4 text-xs text-amber-100 sm:text-sm">
          <div>
            <strong>{refreshing ? 'Refreshing score…' : failed ? 'Refresh failed.' : 'Offline.'}</strong>{' '}
            Scores may be out of date. Chat, predictions, Ask and other actions require a connection.
          </div>
          <button className="glass-secondary-btn shrink-0" disabled={refreshing} onClick={retry}>Reconnect</button>
        </div>
        {id && <Link className="inline-block text-xs font-semibold text-emerald-300 underline" to="/matches">← All saved matches</Link>}
        {error ? <p role="alert" className="text-sm text-rose-200">This browser couldn’t open saved scorecards.</p> :
          !cards ? <p className="text-sm text-slate-300">Checking this device…</p> :
          !id ? cards.length ? cards.map(row =>
            <Link key={row.id} className="glass-panel block font-bold text-white transition hover:border-emerald-400/45" to={'/matches/' + encodeURIComponent(row.id)}>
              {row.board.match.title} · <span className="text-xs font-normal text-slate-300">{new Date(row.savedAt).toLocaleString()}</span>
            </Link>) : <p className="glass-panel text-sm text-slate-300">Open a match online to save its scorecard here.</p> :
          !card || !match ? <p className="glass-panel text-sm text-slate-300">No saved scorecard for this match. Open it when connected.</p> : <>
            <p className="text-xs text-slate-300">Last updated <time dateTime={new Date(card.savedAt).toISOString()}>{new Date(card.savedAt).toLocaleString()}</time></p>
            <Scoreboard board={card.board} />
            <div className="grid gap-4 sm:grid-cols-2">
              {[match.teamA, match.teamB].map(team => <section key={team.code} className="glass-panel">
                <h2 className="flex items-center gap-2 text-base font-bold text-white">{picture(team.logoUrl)}{team.name}</h2>
                <ul className="mt-2 space-y-2 text-sm text-slate-200">{team.players?.map(player => <li key={player.name} className="flex items-center gap-2">
                  {picture(player.imageUrl)}{player.name}
                </li>)}</ul>
              </section>)}
            </div>
          </>}
      </main>
    </div>
  );
}
