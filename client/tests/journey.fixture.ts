const frame = document.createElement('iframe');
frame.style.cssText = 'width:1280px;height:900px';
frame.src = '/signup';
document.body.append(frame);

async function run() {
  const wait = async (check: () => unknown, label: string) => {
    for (let i = 0; i < 400; i++) {
      const value = check();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error(label);
  };
  const doc = () => frame.contentDocument!;
  const path = () => frame.contentWindow!.location.pathname;
  const button = (label: string) => Array.from(doc().querySelectorAll('button')).find(el => {
    const copy = el.cloneNode(true) as HTMLButtonElement;
    copy.querySelectorAll('[aria-hidden="true"]').forEach(node => node.remove());
    return copy.textContent?.trim().startsWith(label) && !el.disabled;
  });
  const click = async (label: string) => (await wait(() => button(label), label) as HTMLButtonElement).click();
  const fill = (selector: string, value: string) => {
    const input = doc().querySelector<HTMLInputElement>(selector);
    if (!input) throw new Error('Missing ' + selector);
    const view = frame.contentWindow!;
    Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new view.Event('input', { bubbles: true }));
    input.dispatchEvent(new view.Event('change', { bubbles: true }));
  };
  const form = async (values: Record<string, string>, label: string) => {
    await wait(() => doc()?.querySelector('form input[name="email"]'), label + ' form');
    for (const [name, value] of Object.entries(values)) fill('[name="' + name + '"]', value);
    if (label === 'Create Account') doc().querySelector<HTMLInputElement>('form input[type="checkbox"]')?.click();
    await click(label);
  };
  const logout = async () => {
    const el = await wait(() => doc().querySelector<HTMLButtonElement>('[aria-label="Log out"]') ?? button('Log out'), 'logout');
    (el as HTMLButtonElement).click();
    await wait(() => path() === '/login', 'login redirect');
  };
  const link = async (href: string) => {
    const el = await wait(() => doc().querySelector<HTMLAnchorElement>('a[href="' + href + '"]'), href);
    (el as HTMLAnchorElement).click();
  };
  await form({ name: 'Browser Fan', email: 'browser-fan@example.org', password: 'JourneyPassword123!',
    confirm: 'JourneyPassword123!' }, 'Create Account');
  await wait(() => path() === '/', 'home after signup');
  await logout();
  await form({ email: 'browser-fan@example.org', password: 'JourneyPassword123!' }, 'Sign In');
  await wait(() => path() === '/', 'home after login');
  await link('/matches/demo');
  await wait(() => doc().body.innerText.includes('Ball-by-ball feed'), 'live feed');
  await wait(() => doc().body.innerText.includes('Connected'), 'socket connection');
  const boardRequests = () => frame.contentWindow!.performance.getEntriesByType('resource')
    .filter(entry => entry.name.includes('/scoreboard')).length;
  await new Promise(resolve => setTimeout(resolve, 800));
  const initialRequests = boardRequests();
  const initialBall = doc().body.innerText.match(/Over \d+ · Ball \d+/)?.[0];
  await wait(() => doc().body.innerText.match(/Over \d+ · Ball \d+/)?.[0] !== initialBall, 'live score update');
  if (boardRequests() !== initialRequests) throw new Error('scoreboard fetched for a live ball');
  await click('Predictions');
  await wait(() => doc().querySelector('input[name="bucket"]'), 'prediction options');
  (doc().querySelector('input[name="bucket"][value="6-10"]') as HTMLInputElement).click();
  await click('Submit prediction');
  await wait(() => doc().body.innerText.includes('Prediction saved'), 'prediction saved');
  await click('Chat');
  await wait(() => doc().querySelector('#chat-text'), 'chat input');
  fill('#chat-text', 'Browser message');
  await click('Send');
  await wait(() => doc().body.innerText.includes('Browser message'), 'sent chat');
  await fetch('/test-peer-message', { method: 'POST' });
  await wait(() => doc().body.innerText.includes('Peer message'), 'realtime peer chat');
  await click('AI Insights');
  await wait(() => doc().querySelector('#question'), 'ask input');
  fill('#question', 'What is the score?');
  await click('Ask');
  await wait(() => doc().body.innerText.includes('Answer ·'), 'grounded answer');
  await click('Innings Recap');
  await wait(() => doc().body.innerText.includes('Innings'), 'recap');
  await click('Leaderboard');
  await wait(() => doc().body.innerText.includes('Leaderboard'), 'leaderboard');
  await logout();
  await form({ email: 'browser-admin@example.org', password: 'JourneyPassword123' }, 'Sign In');
  await link('/admin');
  await wait(() => path() === '/admin', 'admin redirect');
  await click('Create a match');
  await wait(() => doc().querySelector('[name="title"]'), 'match editor');
  fill('[name="title"]', 'Browser fixture');
  fill('[name="venue"]', 'Ground');
  fill('[name="startTime"]', '2030-01-01T12:00:00');
  const teams = Array.from(doc().querySelectorAll('fieldset')).filter(el => /^Team [12]$/.test(el.querySelector(':scope > legend')?.textContent ?? ''));
  if (teams.length !== 2) throw new Error('team editors');
  for (const [i, team] of teams.entries()) {
    const inputs = team.querySelectorAll<HTMLInputElement>('input:not([type="file"])');
    const view = frame.contentWindow!;
    for (const [j, input] of Array.from(inputs).slice(0, 2).entries()) {
      Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')!.set!.call(input, j ? ['IND', 'AUS'][i] : ['India', 'Australia'][i]);
      input.dispatchEvent(new view.Event('input', { bubbles: true }));
      input.dispatchEvent(new view.Event('change', { bubbles: true }));
    }
    (team.querySelector('button') as HTMLButtonElement).click();
    await wait(() => team.querySelector('fieldset'), 'player editor');
    const player = team.querySelector('fieldset')!.querySelector<HTMLInputElement>('input:not([type="file"])')!;
    Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')!.set!.call(player, ['Alex', 'Sam'][i]);
    player.dispatchEvent(new view.Event('input', { bubbles: true }));
    player.dispatchEvent(new view.Event('change', { bubbles: true }));
  }
  await click('Create match');
  await wait(() => doc().body.innerText.includes('Match saved.'), 'admin saved match');
  await wait(() => button('start'), 'simulator controls');
  for (const action of ['start', 'pause', 'resume', 'stop']) await click(action);
}
run().then(() => fetch('/test-result/pass')).catch(error => {
  const invalid = Array.from(frame.contentDocument?.querySelectorAll<HTMLInputElement>(':invalid') ?? [])
    .map(input => input.name || input.closest('label')?.textContent?.trim());
  const details = frame.contentDocument?.body.innerText.slice(-1200);
  return fetch('/test-result/' + encodeURIComponent(error.message + ' | ' + JSON.stringify(invalid) + ' | ' + details));
});
