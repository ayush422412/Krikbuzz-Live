import assert from 'node:assert/strict';
import test from 'node:test';
import { chatError, mergeMessages, recoverHistory, type ChatMessage } from '../src/services/chatHistory.ts';

function message(id: string, matchId = 'one'): ChatMessage {
  return { id, matchId, text: id, createdAt: '2026-12-24T12:00:00.000Z', sender: { name: 'Fan' } };
}

test('history, send response and live duplicates merge once in stable order within a match', () => {
  const first = message('a');
  const second = message('b');
  const foreign = message('c', 'two');
  assert.deepEqual(mergeMessages('one', [second], [second, first, foreign]), [first, second]);
  assert.deepEqual(mergeMessages('two', [first, second], [first, foreign]), [foreign]);
});

test('initial read loads one page, reconnect continues past overlapping live events to the saved cursor', async () => {
  const cursors: (string | undefined)[] = [];
  const load = async (before?: string) => {
    cursors.push(before);
    return before === 'older'
      ? { messages: [message('a'), message('b')], nextCursor: 'unused' }
      : { messages: [message('c'), message('d')], nextCursor: 'older' };
  };
  const first = await recoverHistory(load, undefined);
  assert.equal(first.nextCursor, 'older');
  assert.deepEqual(cursors, [undefined]);
  const recovered = await recoverHistory(load, 'a');
  assert.equal(recovered.newest, 'd');
  assert.deepEqual(cursors, [undefined, undefined, 'older']);
  const merged = mergeMessages('one', [message('a'), message('d')], recovered.messages);
  assert.deepEqual(merged.map(item => item.id), ['a', 'b', 'c', 'd']);
});

test('new messages arriving between reconnect pages survive the history merge in timestamp order', async () => {
  const missed = message('b');
  const live = { ...message('a'), createdAt: '2026-12-24T12:00:01.000Z' };
  const reply = { ...message('c'), createdAt: '2026-12-24T12:00:02.000Z' };
  let visible: ChatMessage[] = [];
  const result = await recoverHistory(async before => {
    if (!before) return { messages: [live], nextCursor: 'older' };
    // Late delivery from the previous room, a reply, and a duplicate socket event.
    visible = mergeMessages('one', visible, [message('z', 'two'), reply, live]);
    return { messages: [missed], nextCursor: null };
  }, null);
  visible = mergeMessages('one', visible, result.messages);
  assert.deepEqual(visible, [missed, live, reply]);
  assert.deepEqual(mergeMessages('one', visible, [reply]), visible);
});

test('empty history and failed history requests are distinct', async () => {
  const empty = await recoverHistory(async () => ({ messages: [], nextCursor: null }), null);
  assert.deepEqual(empty, { messages: [], newest: null, nextCursor: null });
  await assert.rejects(recoverHistory(async () => { throw new Error('offline'); }, 'a'), /offline/);
});

test('send errors distinguish moderation, throttling, role and availability', () => {
  assert.match(chatError(422), /rephrase/);
  assert.match(chatError(429), /five messages/);
  assert.match(chatError(403), /Only fans/);
  assert.match(chatError(503), /temporarily unavailable/);
  assert.match(chatError('FETCH_ERROR'), /Check chat/);
});
