import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { addLines, askError, type Commentary } from '../src/services/matchAI.ts';

test('live commentary and overlapping history stay unique and match-specific', () => {
  const line: Commentary = { matchId: 'a', innings: 1, deliverySeq: 2, text: 'Two runs', timestamp: 'now' };
  const lines = addLines('a', {}, [line, { ...line, matchId: 'b', deliverySeq: 3 }]);
  addLines('a', lines, [line, { ...line, deliverySeq: 1, text: 'Dot' }]);
  assert.deepEqual(Object.keys(lines), ['1', '2']);
  assert.equal(lines[2].text, 'Two runs');
  assert.deepEqual(addLines('b', {}, Object.values(lines)), {});
  assert.match(askError({ status: 429 }), /minute/);
  assert.doesNotMatch(askError({ status: 503, data: 'private' }), /private/);
});

test('AI queries recover commentary gaps, refresh pending summaries and submit only the question', async t => {
  const vite = await createServer({
    cacheDir: 'node_modules/.vite-test-ai',
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('http://localhost/api') },
    oxc: { jsx: { runtime: 'automatic' } },
  });
  t.after(() => vite.close());
  const { aiApi } = await vite.ssrLoadModule('/src/services/aiApi.ts');
  const { session } = await vite.ssrLoadModule('/src/features/auth/session.ts');
  t.mock.method(session, 'read', () => null);
  const { store } = await vite.ssrLoadModule('/src/app/store.ts');
  t.after(() => store.dispatch(aiApi.util.resetApiState()));
  let ready = false;
  let reads = 0;
  const requests: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (req: Request) => {
    const url = new URL(req.url);
    if (url.pathname === '/api/matches/demo/ask') {
      requests.push([req.method, await req.json()]);
      return Response.json({ answer: 'Only recorded facts are available.' });
    }
    if (url.pathname.endsWith('/commentary')) {
      const seq = url.searchParams.get('since') === '0' ? (ready ? 1 : 2) : 2;
      return Response.json({ commentary: [{ matchId: 'demo', deliverySeq: seq, text: 'Line ' + seq }],
        nextSince: seq === 1 ? 1 : null });
    }
    if (url.pathname.endsWith('/summary')) {
      reads++;
      return Response.json(ready ? { status: 'completed', summary: 'Final score', highlights: ['A', 'B', 'C'] }
        : { status: 'pending' });
    }
    return Response.json({ innings: [{ status: 'COMPLETED', inningsNumber: 1, battingTeam: 'teamA' }] });
  });
  const id = 'demo';
  const arg = { id, innings: 1 };
  const { commentary, summary, ask, inningsList } = aiApi.endpoints;
  const initial = await store.dispatch(commentary.initiate(id)).unwrap();
  assert.deepEqual(Object.keys(initial), ['2']);
  await store.dispatch(summary.initiate(arg)).unwrap();
  await store.dispatch(inningsList.initiate({ id, stage: '1-COMPLETED' })).unwrap();
  ready = true;
  const invalidate = async (type: string, key: string) => {
    store.dispatch(aiApi.util.invalidateTags([{ type, id: key }]));
    await Promise.all(store.dispatch(aiApi.util.getRunningQueriesThunk()));
  };
  await invalidate('Summary', 'demo:1');
  assert.equal(summary.select(arg)(store.getState()).data.status, 'completed');
  await invalidate('MatchAI', id);
  assert.equal(reads, 2);
  assert.deepEqual(Object.keys(commentary.select(id)(store.getState()).data), ['1', '2']);
  const question = 'Forecast?';
  const answer = await store.dispatch(ask.initiate({ id, question })).unwrap();
  assert.match(answer.answer, /recorded facts/);
  assert.deepEqual(requests, [['POST', { question }]]);
  const { default: MatchAI } = await vite.ssrLoadModule('/src/components/MatchAI.tsx');
  const { default: BallFeed } = await vite.ssrLoadModule('/src/components/BallFeed.tsx');
  const render = (child: ReturnType<typeof createElement>) =>
    renderToStaticMarkup(createElement(Provider, { store, children: child }));
  const board = { match: { _id: id, currentInnings: 1, teamA: { name: 'Alpha' } }, innings: { status: 'COMPLETED' } };
  const html = render(createElement(MatchAI, { board }));
  assert.match(html, /Innings 1 · Alpha/);
  assert.match(html, /<li>A<\/li><li>B<\/li><li>C<\/li>/);
  assert.match(html, /for="question"/);
  const feed = render(createElement(BallFeed, { id, balls: [{ matchId: id, seq: 2, extras: {} }] }));
  assert.match(feed, /Line 2/);
  assert.doesNotMatch(feed, /Line 1/);
});
