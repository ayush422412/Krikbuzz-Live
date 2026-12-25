import assert from 'node:assert/strict';
import test from 'node:test';

test('worker accepts a verified wicket shape and routes clicks to the shared match', async t => {
  const listeners = new Map<string, (event: object) => void>();
  const origin = 'https://example.org';
  const shown: { title: string; options: NotificationOptions }[] = [];
  const actions: string[] = [];
  const target = origin + '/matches/demo';
  const tab = {
    url: target,
    focus: async () => { actions.push('focus'); },
    navigate: async (url: string) => { actions.push(url); return tab; },
  };
  const tabs = [tab];
  Object.assign(globalThis, {
    shell: { version: 'fixture', paths: [] },
    self: {
      addEventListener: (type: string, listener: (event: object) => void) => listeners.set(type, listener),
      location: { origin },
      registration: {
        showNotification: async (title: string, options: NotificationOptions) => { shown.push({ title, options }); },
      },
      clients: {
        matchAll: async () => tabs,
        openWindow: async (url: string) => actions.push('open ' + url),
      },
    },
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'self');
    Reflect.deleteProperty(globalThis, 'shell');
  });
  await import('../src/worker.ts');
  async function emit(name: string, event: object) {
    let work: Promise<unknown> | undefined;
    listeners.get(name)!({ ...event, waitUntil: (task: Promise<unknown>) => { work = task; } });
    await work;
  }
  const push = (matchId: string, seq: number) => emit('push', {
    data: { json: () => ({ title: 'Wicket!', body: 'Batter dismissed', data: { matchId, seq } }) },
  });
  await push('../admin', 2);
  await push('demo', 0);
  await push('demo', 2);
  assert.deepEqual(shown, [{ title: 'Wicket!', options: {
    body: 'Batter dismissed', icon: '/icon-192.png', tag: 'wicket:demo:2', data: { matchId: 'demo', seq: 2 },
  } }]);
  const click = (data: unknown) => emit('notificationclick', { notification: { data, close() {} } });
  await click({ matchId: '//other.example' });
  await click(shown[0].options.data);
  tab.url = origin + '/matches';
  await click(shown[0].options.data);
  tabs.pop();
  await click(shown[0].options.data);
  assert.deepEqual(actions, ['focus', target, 'focus', 'open ' + target]);
});
