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
    <div className="shell min-h-svh bg-slate-50 text-slate-900">
      <main className="page-width space-y-4 py-6">
        <h1 className="text-2xl font-bold">Saved scorecards</h1>
        <div role="status" className="rounded-xl bg-amber-100 p-4 text-amber-950">
          <strong>{refreshing ? 'Refreshing score…' : failed ? 'Refresh failed.' : 'Offline.'}</strong>{' '}
          Scores may be out of date. Chat, predictions, Ask and other actions require a connection.
          <button className="ml-2 min-h-11 font-bold underline" disabled={refreshing} onClick={retry}>Reconnect</button>
        </div>
        {id && <Link className="inline-block underline" to="/matches">All saved matches</Link>}
        {error ? <p role="alert">This browser couldn’t open saved scorecards.</p> :
          !cards ? <p>Checking this device…</p> :
          !id ? cards.length ? cards.map(row =>
            <Link key={row.id} className="panel block font-bold" to={'/matches/' + encodeURIComponent(row.id)}>
              {row.board.match.title} · {new Date(row.savedAt).toLocaleString()}
            </Link>) : <p>Open a match online to save its scorecard here.</p> :
          !card || !match ? <p>No saved scorecard for this match. Open it when connected.</p> : <>
            <p>Last updated <time dateTime={new Date(card.savedAt).toISOString()}>{new Date(card.savedAt).toLocaleString()}</time></p>
            <Scoreboard board={card.board} />
            <div className="grid gap-4 sm:grid-cols-2">
              {[match.teamA, match.teamB].map(team => <section key={team.code} className="panel">
                <h2 className="flex items-center gap-2 font-bold">{picture(team.logoUrl)}{team.name}</h2>
                <ul>{team.players?.map(player => <li key={player.name} className="mt-2 flex items-center gap-2">
                  {picture(player.imageUrl)}{player.name}
                </li>)}</ul>
              </section>)}
            </div>
          </>}
      </main>
    </div>
  );
}
