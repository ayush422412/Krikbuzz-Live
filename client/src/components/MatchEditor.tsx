import { useState, type SubmitEvent } from 'react';
import { matchApi, type Match, type Team } from '../services/matchApi';
import SquadEditor, { button, field, type Squad } from './SquadEditor';

function draft(team?: Team): Squad {
  return { name: '', code: '', ...team, players: team?.players ?? [] };
}

export default function MatchEditor({ match, saved, failure, cancel }: {
  match?: Match; saved: (id: string) => void; failure: (error: unknown) => void; cancel?: () => void;
}) {
  const [a, setA] = useState(() => draft(match?.teamA));
  const [b, setB] = useState(() => draft(match?.teamB));
  const [create] = matchApi.useCreateMatchMutation();
  const [edit] = matchApi.useEditMatchMutation();
  const [upload] = matchApi.useUploadMutation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = !!match && match.status !== 'UPCOMING';
  const date = match && new Date(match.startTime);
  const local = date && new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);

  async function image(photo: Squad['logoUrl']) {
    return photo instanceof File ? (await upload(photo).unwrap()).url : photo;
  }

  async function prepare(team: Squad): Promise<Team> {
    const logoUrl = await image(team.logoUrl);
    const players = [];
    for (const player of team.players) players.push({ ...player, imageUrl: await image(player.imageUrl) });
    return { ...team, logoUrl, players };
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? '').trim();
    const title = value('title');
    const venue = value('venue');
    const format = value('format') || match?.format;
    const start = new Date(value('startTime'));
    if (!title || !venue || !a.name.trim() || !b.name.trim()) return setError('Fill in all match details.');
    if (a.name.trim().toLowerCase() === b.name.trim().toLowerCase() || a.code === b.code) {
      return setError('Use different team names and codes.');
    }
    for (const team of [a, b]) {
      const names = team.players.map(p => p.name.trim().replace(/\s+/g, ' ').toLowerCase());
      if (names.includes('') || new Set(names).size !== names.length) return setError('Enter unique player names for ' + team.name + '.');
    }
    if (format !== 'TEST' && format !== 'ODI' && format !== 'T20') return setError('Choose a format.');
    if (!Number.isFinite(start.getTime())) return setError('Enter a valid start time.');
    setBusy(true);
    setError('');
    try {
      const input = { title, venue, format, startTime: start.toISOString(), teamA: await prepare(a), teamB: await prepare(b) } as const;
      const result = await (match ? edit({ id: match._id, input }) : create(input)).unwrap();
      saved(result._id);
    } catch (err) {
      failure(err);
      const status = err && typeof err === 'object' && 'status' in err ? err.status : null;
      setError(status === 409 ? 'Match changed. Reopen it before editing.' : 'Could not save. Check match details and image files.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 text-xs font-semibold text-slate-200 sm:text-sm">
      <fieldset disabled={busy} className="grid min-w-0 gap-4 md:grid-cols-2">
        <label className="space-y-1.5"><span>Match title</span><input className={field} name="title" defaultValue={match?.title} required maxLength={200} /></label>
        <label className="space-y-1.5"><span>Venue</span><input className={field} name="venue" defaultValue={match?.venue} required maxLength={200} /></label>
        <label className="space-y-1.5"><span>Format</span><select className={field} name="format" disabled={locked} defaultValue={match?.format}>
          <option>T20</option><option>ODI</option><option>TEST</option>
        </select></label>
        <label className="min-w-0 space-y-1.5"><span>Start time (local)</span><input className={field} name="startTime" step="1" type="datetime-local" defaultValue={local} required /></label>
        <p className="text-xs font-normal text-slate-300/80 md:col-span-2">{locked ? 'Format and batting order are locked once play starts.' :
          'Matches start as upcoming. Add players in batting order. The simulator fills empty slots.'} Optional photos accept JPEG, PNG or WebP up to 2 MB.</p>
        <SquadEditor side="1" team={a} change={setA} locked={locked} />
        <SquadEditor side="2" team={b} change={setB} locked={locked} />
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 md:col-span-2">
          {cancel ? (
            <button type="button" className="glass-secondary-btn px-5" onClick={cancel}>Cancel</button>
          ) : <span />}
          <button className={button}>{busy ? 'Saving…' : match ? 'Save changes' : 'Create match'}</button>
        </div>
        {error && <p role="alert" className="text-xs text-rose-200 md:col-span-2">{error}</p>}
      </fieldset>
    </form>
  );
}
