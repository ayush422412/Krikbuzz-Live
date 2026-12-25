import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import mongoose from 'mongoose';
import * as webpush from 'web-push';
import { Queue } from 'bullmq';
import { connectTestDatabase } from './database.ts';
import { verifyDemoViewers } from './fixtures/pushViewers.ts';
import { createRedisClient } from '../src/config/redis.ts';
import app from '../src/app.ts';
import Match from '../src/models/Match.ts';
import Innings from '../src/models/Innings.ts';
import User from '../src/models/User.ts';
import PushSubscription from '../src/models/PushSubscription.ts';
import WicketAlert from '../src/models/WicketAlert.ts';
import { persistDelivery } from '../src/services/deliveryService.ts';
import { deliveryEvents, deliveryTransaction } from '../src/services/deliveryTransaction.ts';
import { startWicketPush } from '../src/services/wicketPush.ts';
import { registerUser } from '../src/services/authService.ts';

test('fan opt-in, transaction rollback, committed wickets, per-device retries and cleanup',
  { skip: !process.env.REDIS_URL, timeout: 60000 }, async t => {
    const db = 'push_test_' + randomUUID();
    process.env.JWT_SECRET = randomUUID();
    process.env.JWT_EXPIRES_IN = '1h';
    delete process.env.VAPID_PRIVATE_KEY;
    await connectTestDatabase(db);
    await Promise.all([PushSubscription.init(), WicketAlert.init()]);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    assert(addr && typeof addr !== 'string');
    const base = 'http://127.0.0.1:' + addr.port + '/api/push/';
    const connection = createRedisClient('push-test');
    await connection.connect();
    const queue = new Queue('wickets-' + db, { connection });
    const listeners = deliveryEvents.listenerCount('committed');
    let worker: Awaited<ReturnType<typeof startWicketPush>>;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    t.after(async () => {
      release();
      await worker?.stop();
      await queue.obliterate({ force: true });
      await queue.close();
      connection.destroy();
      server.close();
      if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    });
    const account = (name: string) => registerUser({ name, email: randomUUID() + '@example.org', password: randomUUID() });
    const [a, b, other, optedOut, admin] = await Promise.all(['Alex', 'Bea', 'Chris', 'Dev', 'Admin'].map(account));
    await User.updateOne({ _id: admin.user.id }, { role: 'admin' });
    const create = (publicId: string) => Match.create({
      publicId, title: 'Fixture', format: 'T20', venue: 'Ground', startTime: new Date(),
      teamA: { name: 'Alpha', code: 'AL' }, teamB: { name: 'Beta', code: 'BT' },
    });
    const match = await create('demo');
    await create('other');
    const innings = await Innings.create({
      matchId: match._id, inningsNumber: 1, battingTeam: 'teamA', bowlingTeam: 'teamB',
    });
    const request = (token: string, body: object, method = 'POST', path = 'subscribe') =>
      fetch(base + path, { method, headers: { 'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }) }, body: JSON.stringify(body) });
    function join(name: string, matchId = 'demo') {
      return { matchId, subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/' + name,
        keys: { p256dh: webpush.generateVAPIDKeys().publicKey, auth: randomBytes(16).toString('base64url') } } };
    }
    const first = join('first');
    assert.equal(await startWicketPush(), undefined);
    assert.deepEqual(await (await fetch(base + 'config')).json(), { publicKey: null });
    assert.equal((await request(a.token, first)).status, 503);
    const keys = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
    process.env.VAPID_SUBJECT = 'mailto:alerts@example.org';
    assert.deepEqual(await (await fetch(base + 'config')).json(), { publicKey: keys.publicKey });
    assert.equal((await request('', first)).status, 401);
    assert.equal((await request(admin.token, first)).status, 403);
    assert.equal((await request(a.token, { ...first, userId: b.user.id })).status, 400);
    assert.equal((await request(a.token, join('unused', 'missing'))).status, 404);
    const unsafe = join('invalid');
    unsafe.subscription.endpoint = 'https://localhost/internal';
    assert.equal((await request(a.token, unsafe)).status, 400);
    assert.deepEqual(await (await request(a.token, first)).json(), { subscribed: true });
    assert.equal((await request(a.token, first)).status, 200);
    assert.equal((await request(b.token, first)).status, 409);
    assert.equal(await PushSubscription.countDocuments(), 1);
    const device = { matchId: 'demo', endpoint: first.subscription.endpoint };
    assert.deepEqual(await (await request(a.token, device, 'POST', 'status')).json(), { subscribed: true });
    assert.equal((await request(b.token, join('retry'))).status, 200);
    assert.equal((await request(a.token, join('expired'))).status, 200);
    assert.equal((await request(other.token, join('other', 'other'))).status, 200);
    const off = join('off');
    await request(optedOut.token, off);
    assert.equal((await request(optedOut.token, { endpoint: off.subscription.endpoint, matchId: 'demo' }, 'DELETE')).status, 200);

    const calls: string[] = [];
    const accepted: string[] = [];
    let started!: () => void;
    const sending = new Promise<void>(resolve => { started = resolve; });
    const payloads: string[] = [];
    worker = await startWicketPush(async (sub, payload, options) => {
      webpush.generateRequestDetails(sub, payload, options);
      const name = sub.endpoint.split('/').at(-1)!;
      calls.push(name);
      started();
      payloads.push(payload);
      await gate;
      if (name === 'expired') throw { statusCode: 410 };
      if (name === 'retry' && calls.filter(x => x === name).length === 1) throw { statusCode: 503 };
      accepted.push(name);
    });
    assert(worker);
    const ball = { matchId: match.id, inningsId: innings.id, striker: 'Alex', nonStriker: 'Sam', bowler: 'Lee' };
    await persistDelivery({ ...ball, batRuns: 2 }, 'first');
    assert.equal(await WicketAlert.countDocuments(), 0);
    const wicket = { ...ball, batRuns: 0, wicket: true, dismissalType: 'BOWLED' as const,
      dismissedPlayer: 'Alex', newBatter: 'Chris' };
    await assert.rejects(deliveryTransaction(match.id, async tx => {
      await persistDelivery(wicket, 'rollback', tx);
      throw new Error('rollback');
    }), /rollback/);
    assert.equal(await WicketAlert.countDocuments(), 0);
    const committed = once(deliveryEvents, 'committed');
    const saved = await persistDelivery(wicket, 'second');
    assert.equal((await committed)[0].seq, 2);
    await sending;
    assert.equal(accepted.length, 0);
    for (const viewer of [a, b, optedOut, other]) {
      const response: Response = await fetch('http://127.0.0.1:' + addr.port + '/api/matches/demo/balls', {
        headers: { Authorization: 'Bearer ' + viewer.token },
      });
      const { balls }: { balls: { seq: number; wicket: boolean }[] } = await response.json();
      assert.deepEqual(balls.map(item => item.seq), [1, 2]);
      assert.equal(balls[1].wicket, true);
    }
    assert.equal(await Match.countDocuments({ publicId: 'demo' }), 1);
    assert.deepEqual(await persistDelivery(wicket, 'second'), saved);
    assert.equal(await WicketAlert.countDocuments(), 1);
    release();
    for (let i = 0; i < 240 && await WicketAlert.exists({}); i++) await wait(50);
    assert.equal(await WicketAlert.countDocuments(), 0);
    assert.deepEqual(calls.sort(), ['expired', 'first', 'retry', 'retry']);
    assert.deepEqual(accepted.sort(), ['first', 'retry']);
    if (process.env.CHROME_PATH) {
      await verifyDemoViewers(process.env.CHROME_PATH, [
        { token: a.token, endpoint: device.endpoint, subscribed: true },
        { token: b.token, endpoint: join('retry').subscription.endpoint, subscribed: true },
        { token: other.token, endpoint: join('other').subscription.endpoint, subscribed: false },
        { token: optedOut.token, endpoint: off.subscription.endpoint, subscribed: false },
      ]);
      t.diagnostic('Four Chrome sessions verified shared Demo and separate fan preferences');
    }
    for (const payload of payloads) assert.deepEqual(JSON.parse(payload), {
      title: 'Wicket!', body: 'AL vs BT: Alex dismissed — 2/1', data: { matchId: 'demo', seq: 2 },
    });
    assert.equal(await PushSubscription.countDocuments({ userId: a.user.id }), 1);
    await request(a.token, { endpoint: device.endpoint }, 'DELETE');
    assert.equal(await PushSubscription.countDocuments({ userId: a.user.id }), 0);
    await worker.stop();
    worker = undefined;
    assert.equal(deliveryEvents.listenerCount('committed'), listeners);
  });
