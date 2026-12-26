import type { Extras, Scoreboard, Team } from './matchApi';

export interface SavedCard {
  id: string;
  savedAt: number;
  board: Scoreboard;
  pictures: Record<string, string>;
}

const limit = 10;
const image = (path?: string) => typeof path === 'string' && /^\/api\/images\/[a-f0-9-]{36}\.webp$/.test(path) ? path : undefined;

function text(value: string) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid scorecard');
  return value;
}
function number(value: number) {
  if (!Number.isFinite(value) || value < 0) throw new Error('Invalid scorecard');
  return value;
}
function extras(e: Extras) {
  return { wides: number(e.wides), noBalls: number(e.noBalls), byes: number(e.byes),
    legByes: number(e.legByes), penaltyRuns: number(e.penaltyRuns) };
}
function side(team: Team): Team {
  return { name: text(team.name), code: text(team.code), logoUrl: image(team.logoUrl),
    players: team.players?.slice(0, 11).map(p => ({
      name: text(p.name), role: text(p.role) as typeof p.role, imageUrl: image(p.imageUrl),
      captain: !!p.captain, wicketkeeper: !!p.wicketkeeper,
    })) };
}

// Rebuild public fields at both boundaries. Never spread a server response into storage.
export function publicBoard({ match: m, innings: i, recentDeliveries }: Scoreboard): Scoreboard {
  if (!['LIVE', 'UPCOMING', 'COMPLETED'].includes(m.status) || !Array.isArray(recentDeliveries)
    || !Number.isFinite(Date.parse(m.startTime))) throw new Error('Invalid scorecard');
  return {
    match: {
      _id: text(m._id), publicId: m.publicId ? text(m.publicId) : undefined, title: text(m.title),
      format: text(m.format) as typeof m.format, status: m.status, venue: text(m.venue),
      startTime: text(m.startTime), currentInnings: number(m.currentInnings), teamA: side(m.teamA), teamB: side(m.teamB),
    },
    innings: i === null ? null : {
      _id: text(i._id), inningsNumber: number(i.inningsNumber), status: text(i.status) as typeof i.status,
      battingTeam: side(i.battingTeam), bowlingTeam: side(i.bowlingTeam),
      totalRuns: number(i.totalRuns), totalWickets: number(i.totalWickets), legalBalls: number(i.legalBalls),
      overs: text(i.overs), currentRunRate: number(i.currentRunRate), extras: extras(i.extras),
      ballsRemaining: i.ballsRemaining == null ? null : number(i.ballsRemaining),
      striker: i.striker ? text(i.striker) : null, nonStriker: i.nonStriker ? text(i.nonStriker) : null,
      bowler: i.bowler ? text(i.bowler) : null,
    },
    recentDeliveries: recentDeliveries.slice(-18).filter(b => b.matchId === m._id && b.inningsId === i?._id).map(b => ({
      matchId: text(b.matchId), inningsId: text(b.inningsId), seq: number(b.seq), over: number(b.over),
      ballInOver: number(b.ballInOver), isLegalDelivery: !!b.isLegalDelivery, batsman: text(b.batsman),
      bowler: text(b.bowler), runs: number(b.runs), totalRuns: number(b.totalRuns), wicket: !!b.wicket,
      dismissalType: b.dismissalType ? text(b.dismissalType) : undefined, extras: extras(b.extras),
    })),
  };
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('krikbuzz-public', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('cards', { keyPath: 'id' });
      store.createIndex('savedAt', 'savedAt');
    };
    request.onerror = request.onblocked = () => reject(new Error('Storage unavailable'));
    request.onsuccess = () => resolve(request.result);
  });
}

async function write(card: SavedCard) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('cards', 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore('cards');
      const previous = store.get(card.id);
      previous.onsuccess = () => {
        if (previous.result?.savedAt > card.savedAt) return;
        store.put(card);
        const keys = store.index('savedAt').getAllKeys();
        keys.onsuccess = () => keys.result.slice(0, -limit).forEach(key => store.delete(key));
      };
    });
  } finally { db.close(); }
}

export async function savedCards(): Promise<SavedCard[]> {
  const db = await database();
  try {
    const rows = await new Promise<SavedCard[]>((resolve, reject) => {
      const request = db.transaction('cards').objectStore('cards').getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    return rows.flatMap(row => {
      try {
        const board = publicBoard(row.board);
        if (row.id !== (board.match.publicId || board.match._id) || !Number.isSafeInteger(row.savedAt)
          || row.savedAt <= 0 || row.savedAt > Date.now()) return [];
        const pictures = Object.fromEntries(Object.entries(row.pictures).filter(([key, value]) =>
          image(key) && typeof value === 'string' && value.startsWith('data:image/webp;base64,')));
        return [{ id: row.id, board, pictures, savedAt: row.savedAt }];
      } catch { return []; }
    }).sort((a, b) => b.savedAt - a.savedAt);
  } finally { db.close(); }
}

const thumbnails = new Map<string, Promise<string>>();
function thumbnail(path: string) {
  const cached = thumbnails.get(path);
  if (cached) return cached;
  const task = (async () => {
    const api = new URL(import.meta.env.VITE_API_BASE_URL, location.origin);
    const res = await fetch(new URL(path, api), { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!res.ok || res.headers.get('Content-Type') !== 'image/webp') return '';
    const bitmap = await createImageBitmap(await res.blob());
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 80;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, 80, 80);
    bitmap.close();
    return canvas.toDataURL('image/webp');
  })().catch(() => '');
  if (thumbnails.size >= 240) thumbnails.delete(thumbnails.keys().next().value!);
  thumbnails.set(path, task);
  return task;
}

export async function saveCard(data: Scoreboard, savedAt = Date.now()) {
  const board = publicBoard(data);
  const { match } = board;
  const card: SavedCard = { id: match.publicId || match._id, savedAt, board, pictures: {} };
  await write(card);
  const paths = [match.teamA, match.teamB].flatMap(t => [t.logoUrl, ...(t.players ?? []).map(p => p.imageUrl)]);
  await Promise.all(paths.map(async path => {
    if (path) card.pictures[path] = await thumbnail(path);
  }));
  if (Object.keys(card.pictures).length) await write(card);
}
