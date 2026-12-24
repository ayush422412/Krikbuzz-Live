import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import app from '../src/app.ts';
import Chat from '../src/models/Chat.ts';
import Match from '../src/models/Match.ts';
import User from '../src/models/User.ts';
import { registerUser } from '../src/services/authService.ts';
import { connectTestDatabase } from './database.ts';

const db = 'chat_test_' + randomUUID();
let server: ReturnType<typeof app.listen>;
let base: string;
let fan: Awaited<ReturnType<typeof registerUser>>;
let admin: string;
let demo: string;

before(async () => {
  process.env.JWT_SECRET = randomUUID();
  process.env.JWT_EXPIRES_IN = '1h';
  await connectTestDatabase(db);
  await Promise.all([Chat.init(), User.init(), Match.init()]);
  const account = (name: string) => registerUser({ name, email: randomUUID() + '@example.org', password: randomUUID() });
  fan = await account('Viewer');
  const staff = await account('Staff');
  await User.updateOne({ _id: staff.user.id }, { role: 'admin' });
  admin = staff.token;
  const fixture = (publicId: string) => Match.create({
    publicId, title: 'A vs B', format: 'T20', venue: 'Ground', startTime: new Date(),
    teamA: { name: 'Alpha', code: 'AL' }, teamB: { name: 'Beta', code: 'BT' },
  });
  demo = (await fixture('demo')).id;
  await fixture('other');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  base = 'http://127.0.0.1:' + address.port + '/api/matches/';
});

after(async () => {
  server?.close();
  if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

function post(body: object, token = fan.token, id = 'demo') {
  return fetch(base + id + '/chat', {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
  });
}

test('only authenticated fans can send valid plain text for existing matches', async () => {
  const body = { text: 'Good shot!' };
  assert.equal((await post(body, '')).status, 401);
  assert.equal((await post(body, admin)).status, 403);
  assert.equal((await post(body, fan.token, 'missing')).status, 404);
  assert.equal((await fetch(base + 'missing/chat')).status, 404);
  for (const input of [{}, { text: 42 }, { text: '' }, { text: ' \t\n' }, { text: '\u200D' },
    { text: 'a'.repeat(501) }, { ...body, role: 'admin' }, { ...body, userId: fan.user.id }]) {
    assert.equal((await post(input)).status, 400);
  }
  for (const query of ['limit=0', 'limit=51', 'before=wrong']) {
    assert.equal((await fetch(base + 'demo/chat?' + query)).status, 400);
  }
  assert.equal(await Chat.countDocuments(), 0);
});

test('demo history shares canonical identity, hides private fields and isolates other matches', async () => {
  const response = await post({ text: '  What a\nfantastic shot!  ' });
  assert.equal(response.status, 201);
  const { message } = await response.json();
  const saved = await Chat.findById(message.id).orFail();
  assert.equal(saved.userId.toString(), fan.user.id);
  assert.deepEqual(message, {
    id: saved.id, matchId: demo, text: 'What a fantastic shot!',
    createdAt: saved.createdAt.toISOString(), sender: { name: fan.user.name },
  });
  const history = await (await fetch(base + demo + '/chat')).json();
  assert.deepEqual(history, { messages: [message], nextCursor: null });
  assert.deepEqual(await (await fetch(base + 'other/chat')).json(), { messages: [], nextCursor: null });
});

test('older pages break timestamp ties without repeating or losing messages', async () => {
  const other = await Match.findOne({ publicId: 'other' }).orFail();
  const createdAt = new Date();
  const rows = await Chat.insertMany(['First', 'Second', 'Third'].map(text => ({
    matchId: other._id, userId: fan.user.id, text, createdAt,
  })));
  const path = base + 'other/chat?limit=2';
  const latest = await (await fetch(path)).json();
  assert.equal(latest.messages.length, 2);
  const older = await (await fetch(path + '&before=' + latest.nextCursor)).json();
  assert.equal(older.nextCursor, null);
  assert.deepEqual([...older.messages, ...latest.messages].map(m => m.id), rows.map(row => row.id));
});
