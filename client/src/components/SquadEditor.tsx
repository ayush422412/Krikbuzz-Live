import { useEffect, useState } from 'react';
import type { Player, Team } from '../services/matchApi';

export const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 dark:bg-slate-950';
export const button = 'min-h-11 rounded-xl bg-emerald-800! px-4 py-2 font-semibold text-white! hover:bg-emerald-900! disabled:opacity-60';
type Photo = string | File | undefined;
export function imageSource(path: string) {
  return new URL(path, new URL(import.meta.env.VITE_API_BASE_URL, location.origin)).href;
}
type DraftPlayer = Omit<Player, 'imageUrl'> & { imageUrl?: Photo };
export type Squad = Omit<Team, 'logoUrl' | 'players'> & { logoUrl?: Photo; players: DraftPlayer[] };

function ImagePicker({ photo, label, change }: { photo: Photo; label: string; change: (photo: Photo) => void }) {
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const url = photo instanceof File ? URL.createObjectURL(photo)
      : photo ? imageSource(photo) : '';
    setPreview(url);
    return () => { if (photo instanceof File) URL.revokeObjectURL(url); };
  }, [photo]);

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {preview ? <img className="size-14 rounded-full object-cover" src={preview} alt={label} /> :
        <svg aria-hidden="true" viewBox="0 0 40 40" className="size-14 rounded-full bg-slate-100 fill-slate-400">
          <circle cx="20" cy="14" r="7" /><path d="M6 36a14 14 0 0 1 28 0Z" />
        </svg>}
      <label className="cursor-pointer rounded-lg border p-2 focus-within:ring-2">
        {photo ? 'Replace' : 'Add'} {label}
        <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2097152) {
            return setError('Choose JPEG, PNG or WebP up to 2 MB.');
          }
          setError('');
          change(file);
        }} />
      </label>
      {photo && <button type="button" className="underline" onClick={() => change(undefined)}>Remove {label}</button>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export default function SquadEditor({ side, team, change, locked }: {
  side: string; team: Squad; change: (next: Squad) => void; locked: boolean;
}) {
  function update(index: number, patch: Partial<DraftPlayer>) {
    change({ ...team, players: team.players.map((player, i) =>
      i === index ? { ...player, ...patch } : patch.captain ? { ...player, captain: false } : player) });
  }
  return (
    <fieldset className="min-w-0 space-y-4 rounded-2xl border border-slate-300 p-4">
      <legend className="px-2 text-lg font-bold">Team {side}</legend>
      <ImagePicker label="logo" photo={team.logoUrl} change={logoUrl => change({ ...team, logoUrl })} />
      <label className="block">Team name<input className={field} required maxLength={200} value={team.name}
        onChange={e => change({ ...team, name: e.target.value })} /></label>
      <label className="block">Code (2–8 letters or digits)<input className={field} required pattern="[A-Za-z0-9]{2,8}"
        value={team.code} onChange={e => change({ ...team, code: e.target.value.toUpperCase() })} /></label>
      <h3 className="font-bold">Squad · {team.players.length}/11</h3>
      {team.players.map((player, index) => (
        <fieldset key={index} className="min-w-0 space-y-3 rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
          <legend className="font-bold">Player {index + 1}</legend>
          <ImagePicker label="photo" photo={player.imageUrl} change={imageUrl => update(index, { imageUrl })} />
          <label className="block">Full name<input className={field} required maxLength={200} readOnly={locked}
            value={player.name} onChange={e => update(index, { name: e.target.value })} /></label>
          <label className="block">Playing role<select className={field} value={player.role} onChange={e => {
            const role = e.target.value as Player['role'];
            update(index, { role, wicketkeeper: role === 'wicketkeeper' });
          }}>
            <option value="batter">Batter</option><option value="bowler">Bowler</option>
            <option value="all-rounder">All-rounder</option><option value="wicketkeeper">Wicketkeeper</option>
          </select></label>
          <div className="flex flex-wrap gap-3">
            <label><input type="checkbox" checked={player.captain} onChange={e => update(index, { captain: e.target.checked })} /> Captain</label>
            <label><input type="checkbox" checked={player.wicketkeeper} disabled={player.role === 'wicketkeeper'}
              onChange={e => update(index, { wicketkeeper: e.target.checked })} /> Wicketkeeper</label>
          </div>
          {!locked && <button type="button" className="underline" onClick={() =>
            change({ ...team, players: team.players.filter((_, i) => i !== index) })}>Remove player</button>}
        </fieldset>
      ))}
      {!locked && team.players.length < 11 && <button type="button" className="min-h-11 rounded-xl border px-4" onClick={() =>
        change({ ...team, players: [...team.players, { name: '', role: 'batter', captain: false, wicketkeeper: false }] })}>
        + Add player
      </button>}
    </fieldset>
  );
}
