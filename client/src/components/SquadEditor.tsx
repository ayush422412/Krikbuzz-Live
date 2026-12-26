import { useEffect, useState } from 'react';
import type { Player, Team } from '../services/matchApi';

export const field = 'glass-input mt-1 block w-full min-w-0';
export const button = 'glass-primary-btn';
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
    <div className="flex flex-wrap items-center gap-3 text-xs">
      {preview ? <img className="size-13 rounded-full border border-white/20 object-cover" src={preview} alt={label} /> :
        <svg aria-hidden="true" viewBox="0 0 40 40" className="size-13 rounded-full border border-white/15 bg-white/10 fill-slate-300">
          <circle cx="20" cy="14" r="7" /><path d="M6 36a14 14 0 0 1 28 0Z" />
        </svg>}
      <label className="glass-secondary-btn cursor-pointer focus-within:ring-2">
        + {photo ? 'Replace' : 'Add'} {label}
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
      {photo && <button type="button" className="text-xs font-semibold text-slate-300 underline hover:text-white" onClick={() => change(undefined)}>Remove {label}</button>}
      {error && <p role="alert" className="text-xs text-rose-200">{error}</p>}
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
    <fieldset className="min-w-0 space-y-4 rounded-2xl border border-white/14 bg-white/4 p-4">
      <legend className="px-2 text-base font-extrabold text-white">Team {side}</legend>
      <ImagePicker label="logo" photo={team.logoUrl} change={logoUrl => change({ ...team, logoUrl })} />
      <label className="block space-y-1"><span>Team name</span><input className={field} required maxLength={200} value={team.name}
        onChange={e => change({ ...team, name: e.target.value })} /></label>
      <label className="block space-y-1"><span>Code (2–8 letters or digits)</span><input className={field} required pattern="[A-Za-z0-9]{2,8}"
        value={team.code} onChange={e => change({ ...team, code: e.target.value.toUpperCase() })} /></label>
      <h3 className="text-sm font-bold text-white">Squad · {team.players.length}/11</h3>
      {team.players.map((player, index) => (
        <fieldset key={index} className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-white/5 p-3">
          <legend className="px-1 text-xs font-bold text-emerald-300">Player {index + 1}</legend>
          <ImagePicker label="photo" photo={player.imageUrl} change={imageUrl => update(index, { imageUrl })} />
          <label className="block space-y-1"><span>Full name</span><input className={field} required maxLength={200} readOnly={locked}
            value={player.name} onChange={e => update(index, { name: e.target.value })} /></label>
          <label className="block space-y-1"><span>Playing role</span><select className={field} value={player.role} onChange={e => {
            const role = e.target.value as Player['role'];
            update(index, { role, wicketkeeper: role === 'wicketkeeper' });
          }}>
            <option value="batter">Batter</option><option value="bowler">Bowler</option>
            <option value="all-rounder">All-rounder</option><option value="wicketkeeper">Wicketkeeper</option>
          </select></label>
          <div className="flex flex-wrap gap-4 text-xs text-slate-200">
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-[#10b981]" checked={player.captain} onChange={e => update(index, { captain: e.target.checked })} /> Captain</label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-[#10b981]" checked={player.wicketkeeper} disabled={player.role === 'wicketkeeper'}
              onChange={e => update(index, { wicketkeeper: e.target.checked })} /> Wicketkeeper</label>
          </div>
          {!locked && <button type="button" className="text-xs font-semibold text-rose-300 underline hover:text-rose-200" onClick={() =>
            change({ ...team, players: team.players.filter((_, i) => i !== index) })}>Remove player</button>}
        </fieldset>
      ))}
      {!locked && team.players.length < 11 && <button type="button" className="glass-secondary-btn" onClick={() =>
        change({ ...team, players: [...team.players, { name: '', role: 'batter', captain: false, wicketkeeper: false }] })}>
        + Add player
      </button>}
    </fieldset>
  );
}
