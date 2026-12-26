import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Queue } from 'bullmq';
import mongoose from 'mongoose';
import app from '../src/app.ts';
import { connectRedis, createRedisClient, redisClient } from '../src/config/redis.ts';
import Commentary from '../src/models/Commentary.ts';
import InningsSummary from '../src/models/InningsSummary.ts';
import Delivery from '../src/models/Delivery.ts';
import Innings from '../src/models/Innings.ts';
import Match from '../src/models/Match.ts';
import { registerUser } from '../src/services/authService.ts';
import { startCommentary } from '../src/services/commentaryWorker.ts';
import { persistDelivery } from '../src/services/deliveryService.ts';
import { BallBus, deliveryEvents, deliveryTransaction } from '../src/services/deliveryTransaction.ts';
import { startBallDistribution } from '../src/services/ballDistribution.ts';
import { attachSocketServer } from '../src/sockets/index.ts';
import { connectTestDatabase } from './database.ts';

async function until(check: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 250; i++) {
    if (await check()) return;
    await delay(50);
  }
  assert.fail('Timed out waiting for commentary');
}

async function watch(host: string, matchId: string, token: string) {
  const client = new WebSocket('ws://' + host + '/ws/?EIO=4&transport=websocket&matchId=' + matchId + '&since=0');
  await once(client, 'message');
  const balls: number[] = [];
  const summaries: unknown[] = [];
  const updates: { deliverySeq: number; text: string }[] = [];
  let ready = false;
  client.addEventListener('message', ({ data }) => {
    const packet = String(data);
    if (packet === '2') client.send('3');
    if (!packet.startsWith('42[')) return;
    const [name, payload] = JSON.parse(packet.slice(2));
    if (name === 'replay:complete') ready = true;
    if (name === 'ball') balls.push(payload.seq);
    if (name === 'innings:summary') summaries.push(payload);
    if (name === 'commentary:update') updates.push(payload);
  });
  client.send('40' + JSON.stringify({ token }));
  await until(() => ready);
  return { client, balls, updates, summaries };
}

test('shared Demo AI survives retries and worker restart across two fan sessions without delaying balls',
  { skip: !process.env.REDIS_URL, timeout: 45000 }, async t => {
    const db = 'commentary_test_' + randomUUID();
    process.env.OPENAI_API_KEY = 'test-only';
    process.env.JWT_SECRET = randomUUID();
    process.env.JWT_EXPIRES_IN = '1h';
    await connectTestDatabase(db);
    await connectRedis();
    const server = createServer(app);
    const io = attachSocketServer(server);
    const remote = createServer(app);
    const bus = new BallBus();
    const peer = attachSocketServer(remote, bus);
    const channel = 'krikbuzz:test:' + db;
    const localAdapter = await startBallDistribution(io, channel);
    const remoteAdapter = await startBallDistribution(peer, channel, bus);
    const connection = createRedisClient('commentary-test');
    await connection.connect();
    const queue = new Queue('commentary-' + db, { connection });
    let worker: Awaited<ReturnType<typeof startCommentary>>;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    t.after(async () => {
      release();
      await worker?.stop();
      await Promise.all([io.close(), peer.close()]);
      await Promise.all([localAdapter.stop(), remoteAdapter.stop()]);
      await queue.obliterate({ force: true });
      await queue.close();
      connection.destroy();
      if (redisClient?.isOpen) redisClient.destroy();
      if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    });
    await Promise.all([Match.init(), Innings.init(), Delivery.init(), Commentary.init()]);
    const fixture = (publicId: string) => Match.create({
      publicId, title: 'A vs B', format: 'T20', venue: 'Ground', startTime: new Date(),
      teamA: { name: 'Alpha', code: 'AL' }, teamB: { name: 'Beta', code: 'BT' },
    });
    const match = await fixture('demo');
    const other = await fixture('other');
    const innings = await Innings.create({
      matchId: match._id, inningsNumber: 1, battingTeam: 'teamA', bowlingTeam: 'teamB',
      scoringState: { maxOvers: 1 },
    });
    const ball = { matchId: match.id, inningsId: innings.id, striker: 'Alex', nonStriker: 'Sam', bowler: 'Lee', batRuns: 2 };
    const fan = await registerUser({ name: 'Viewer', email: 'a@example.org', password: randomUUID() });
    const peerFan = await registerUser({ name: 'Peer', email: 'b@example.org', password: randomUUID() });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    const host = '127.0.0.1:' + address.port;
    remote.listen(0, '127.0.0.1');
    await once(remote, 'listening');
    const second = remote.address();
    assert(second && typeof second !== 'string');
    const remoteHost = '127.0.0.1:' + second.port;
    const a = await watch(host, 'demo', fan.token);
    const b = await watch(remoteHost, 'demo', peerFan.token);
    const outside = await watch(remoteHost, other.id, fan.token);
    const http = globalThis.fetch;
    const read = (path: string) => http('http://' + host + '/api/matches/' + path);
    const calls: string[] = [];
    let reject = false;
    let summaries = 0;
    t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
      assert.equal(url, 'https://api.openai.com/v1/chat/completions');
      if (JSON.parse(String(options.body)).response_format.json_schema.name === 'match_answer') {
        return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"fact":"score"}' } }] });
      }
      if (JSON.parse(String(options.body)).response_format.json_schema.name === 'innings_summary') {
        summaries++;
        if (summaries === 1) return new Response('', { status: 503 });
        const highlights = summaries === 2 ? ['rate', 'rate', 'extras'] : ['batting', 'rate', 'extras'];
        const content = JSON.stringify({ overview: 0, highlights });
        return Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] });
      }
      calls.push(String(options.body));
      await gate;
      const line = { lead: '{bowler} to {batter}', outcome: reject || calls.length === 1 ? 'six and a wicket' : '2 runs off the bat' };
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(line) } }] });
    });
    const listeners = deliveryEvents.listenerCount('committed');
    worker = await startCommentary(io);
    assert(worker);
    await assert.rejects(deliveryTransaction(match.id, async tx => {
      await persistDelivery(ball, 'rollback', tx);
      throw new Error('rollback');
    }), /rollback/);
    assert.equal(await Commentary.countDocuments(), 0);
    const receipt = await persistDelivery(ball, 'first');
    await until(() => calls.length === 1 && a.balls.length === 1 && b.balls.length === 1);
    assert.deepEqual(a.balls, [1]);
    assert.equal(a.updates.length, 0);
    assert.equal((await Commentary.findOne().orFail()).status, 'pending');
    assert.equal((await queue.getJob(match.id + '-1'))?.id, match.id + '-1');
    assert.equal(JSON.parse(JSON.parse(calls[0]).messages[1].content).batRuns, 2);
    assert.doesNotMatch(calls[0], /Alex|Lee|Viewer/);
    assert.deepEqual(await persistDelivery(ball, 'first'), receipt);
    release();
    await until(() => a.updates.length === 1 && b.updates.length === 1);
    const saved = await Commentary.findOne({ deliveryId: receipt.id }).orFail();
    assert.equal(saved.status, 'completed');
    assert.equal(saved.text, 'Lee to Alex — 2 runs off the bat.');
    assert.equal(calls.length, 2);
    assert.deepEqual(a.updates, b.updates);
    assert.deepEqual(a.updates[0], {
      matchId: match.id, innings: 1, deliverySeq: 1, text: saved.text, timestamp: saved.updatedAt.toISOString(),
    });

    const failure = t.mock.method(Queue.prototype, 'add', async () => { throw new Error('Redis write failed'); });
    await persistDelivery(ball, 'second');
    await until(() => failure.mock.callCount() === 1);
    await worker.stop();
    worker = undefined;
    failure.mock.restore();
    assert.equal(deliveryEvents.listenerCount('committed'), listeners);
    assert.equal((await Commentary.findOne({ deliverySeq: 2 }).orFail()).status, 'pending');
    // Expire the claim instead of waiting 30 seconds for the next recovery sweep.
    await Commentary.updateOne({ deliverySeq: 2 }, { nextCheck: new Date(0) });
    worker = await startCommentary(io);
    await until(() => a.updates.length === 2 && b.updates.length === 2);
    reject = true;
    await persistDelivery(ball, 'third');
    await until(async () => !!await Commentary.exists({ deliverySeq: 3, status: 'failed' }));
    assert.equal(calls.length, 6);
    assert.equal(await Commentary.countDocuments(), 3);
    assert.deepEqual(a.updates.map(row => row.deliverySeq), [1, 2]);
    assert.deepEqual(b.updates, a.updates);
    assert.deepEqual(outside.updates, []);
    assert.deepEqual(await (await read('demo/commentary?limit=1')).json(), { commentary: [a.updates[0]], nextSince: 1 });
    assert.deepEqual(await (await read(match.id + '/commentary?since=1')).json(), { commentary: [a.updates[1]], nextSince: null });
    assert.deepEqual(await (await read('other/commentary')).json(), { commentary: [], nextSince: null });
    assert.equal((await read('missing/commentary')).status, 404);
    assert.equal((await read('demo/commentary?limit=101')).status, 400);
    assert.equal((await read('demo/commentary?since=-1')).status, 400);
    await worker?.stop();
    worker = undefined;
    reject = false;
    await persistDelivery(ball, 'fourth');
    await persistDelivery(ball, 'fifth');
    assert.equal(await InningsSummary.countDocuments(), 0);
    const final = await persistDelivery(ball, 'sixth');
    assert.deepEqual(await persistDelivery(ball, 'sixth'), final);
    const path = 'demo/innings/1/summary';
    assert.equal((await (await read(path)).json()).status, 'pending');
    assert.equal(a.summaries.length, 0);
    worker = await startCommentary(io);
    await until(() => a.summaries.length === 1 && b.summaries.length === 1);
    assert.equal(summaries, 3);
    assert.equal(await InningsSummary.countDocuments(), 1);
    assert.deepEqual(a.summaries, [{ matchId: match.id, innings: 1, status: 'completed' }]);
    assert.deepEqual(b.summaries, a.summaries);
    assert.deepEqual(outside.summaries, []);
    assert.deepEqual(await (await read(path)).json(), {
      matchId: match.id, innings: 1, status: 'completed',
      summary: 'Alpha finished on 12/0 after 1.0 overs.',
      highlights: ['Top score: 12 by Alex.', 'Run rate: 12.00 per over.', 'Extras contributed 0 runs.'],
    });
    assert.equal((await read('other/innings/1/summary')).status, 404);
    assert.equal((await read('demo/innings/2/summary')).status, 404);
    assert.equal((await read('demo/innings/0/summary')).status, 400);
    await until(() => a.updates.length >= 5 && b.updates.length >= 5);
    assert.deepEqual(a.balls, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(a.balls, b.balls);
    const ordered = (rows: typeof a.updates) => [...rows].sort((x, y) => x.deliverySeq - y.deliverySeq);
    assert.deepEqual(ordered(a.updates), ordered(b.updates));
    assert.deepEqual(ordered(a.updates).map(row => row.deliverySeq), [1, 2, 4, 5, 6]);
    assert.deepEqual(outside.updates, []);
    assert.deepEqual(outside.balls, []);
    assert.equal(await Match.countDocuments({ publicId: 'demo' }), 1);
    for (const [origin, token] of [[host, fan.token], [remoteHost, peerFan.token]]) {
      const base = 'http://' + origin + '/api/matches/';
      const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
      const ask = async (id: string) => {
        const res = await http(base + id + '/ask', { headers, method: 'POST', body: '{"question":"Score?"}' });
        assert.equal(res.status, 200);
        return res.json();
      };
      assert.deepEqual(await ask('demo'), { answer: 'Innings 1: Alpha 12/0 after 1.0 overs (6 legal balls).' });
      assert.match((await ask('other')).answer, /only answer/);
      assert.deepEqual(await (await http(base + path, { headers })).json(), await (await read(path)).json());
      const history = await (await http(base + 'demo/commentary', { headers })).json();
      assert.deepEqual(history.commentary, ordered(a.updates));
    }
    await worker?.stop();
    worker = await startCommentary(io);
    assert.equal(summaries, 3);
    assert.equal(await InningsSummary.countDocuments({ status: 'completed' }), 1);
    await worker?.stop();
    worker = undefined;
    await InningsSummary.updateOne({ matchId: match._id }, { status: 'failed' });
    const fallback = await (await read(path)).json();
    assert.equal(fallback.status, 'failed');
    assert.equal(fallback.recap.summary, 'Alpha finished on 12/0 after 1.0 overs.');
    assert.equal(fallback.recap.highlights.length, 3);
    await InningsSummary.deleteOne({ matchId: match._id });
    assert.deepEqual((await (await read(path)).json()).recap, fallback.recap);
    assert.equal(await Commentary.countDocuments(), 6);
    for (const viewer of [a, b, outside]) viewer.client.close();
  });
