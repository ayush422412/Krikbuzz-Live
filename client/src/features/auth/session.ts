const key = 'krikbuzz.session';
const rememberKey = 'krikbuzz.remember';

function store(kind: 'local' | 'session') {
  try {
    return typeof window === 'undefined' ? null : kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export const session = {
  read: () => store('session')?.getItem(key) ?? store('local')?.getItem(key) ?? null,
  isRemembered: () => store('local')?.getItem(rememberKey) === '1',
  setRemember: (remember: boolean) => {
    const local = store('local');
    if (!local) return;
    if (remember) local.setItem(rememberKey, '1');
    else local.removeItem(rememberKey);
  },
  save: (token: string, remember?: boolean) => {
    const local = store('local');
    const sess = store('session');
    const persist = remember ?? (local?.getItem(rememberKey) === '1');
    if (persist) {
      local?.setItem(key, token);
      local?.setItem(rememberKey, '1');
      sess?.removeItem(key);
    } else {
      sess?.setItem(key, token);
      local?.removeItem(key);
      local?.removeItem(rememberKey);
    }
  },
  clear: () => {
    store('session')?.removeItem(key);
    store('local')?.removeItem(key);
    store('local')?.removeItem(rememberKey);
  },
};
