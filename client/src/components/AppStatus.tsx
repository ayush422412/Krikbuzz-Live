import { useEffect, useRef, useState } from 'react';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function AppStatus() {
  const [online, setOnline] = useState(navigator.onLine && !document.documentElement.hasAttribute('data-offline'));
  const [install, setInstall] = useState<InstallEvent>();
  const prompted = useRef(false);
  const [update, setUpdate] = useState<ServiceWorker>();
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)');
    let handled = standalone.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    function offer(event: Event) {
      event.preventDefault();
      if (!handled && !prompted.current && !standalone.matches) {
        setInstall(event as InstallEvent);
      }
    }
    function installed() {
      handled = true;
      setInstall(undefined);
      setNotice('Krikbuzz Live installed.');
    }
    const network = () => setOnline(navigator.onLine);
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', installed);
    window.addEventListener('online', network);
    window.addEventListener('scorecard-restored', network);
    window.addEventListener('offline', network);
    return () => {
      window.removeEventListener('beforeinstallprompt', offer);
      window.removeEventListener('appinstalled', installed);
      window.removeEventListener('online', network);
      window.removeEventListener('scorecard-restored', network);
      window.removeEventListener('offline', network);
    };
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const workers = navigator.serviceWorker;
    let disposed = false;
    let registration: ServiceWorkerRegistration | undefined;
    let timer: number | undefined;
    let controlled = Boolean(workers.controller);
    function changed() {
      if (controlled) location.reload();
      controlled = true;
    }
    function check() {
      if (registration?.waiting && workers.controller) setUpdate(registration.waiting);
    }
    function found() {
      const next = registration?.installing;
      if (next) next.onstatechange = () => {
        if (!disposed && next.state === 'installed' && workers.controller) setUpdate(next);
      };
    }
    workers.addEventListener('controllerchange', changed);
    const script = import.meta.env.PROD ? '/sw.js' : '/dev-alerts.js';
    workers.register(script, { type: 'module', updateViaCache: 'none' }).then(reg => {
      if (disposed) return;
      registration = reg;
      reg.addEventListener('updatefound', found);
      check();
      found();
      timer = window.setInterval(() => {
        if (navigator.onLine) void reg.update().catch(() => {});
      }, 60 * 60 * 1000);
    }).catch(() => {
      if (!disposed) setNotice('Notification service unavailable.');
    });
    return () => {
      disposed = true;
      window.clearInterval(timer);
      registration?.removeEventListener('updatefound', found);
      workers.removeEventListener('controllerchange', changed);
    };
  }, []);

  async function promptInstall() {
    if (!install || prompted.current) return;
    prompted.current = true;
    setInstall(undefined);
    try {
      await install.prompt();
      await install.userChoice;
    } catch {
      setNotice('Install unavailable. Try your browser menu.');
    }
  }

  if (online && !install && !update && !notice) {
    return <span role="status" className="sr-only">Online</span>;
  }

  return (
    <aside
      aria-label="Application status"
      className="fixed right-4 bottom-4 z-50 flex flex-wrap items-center gap-2 rounded-full border border-white/15 bg-[#0f1d24]/85 px-3.5 py-2 text-xs text-white shadow-xl backdrop-blur-md"
    >
      <span role="status" className="inline-flex items-center gap-2">
        <span
          aria-hidden="true"
          className={'size-2 rounded-full ' + (online ? 'bg-[#a7ea52]' : 'bg-amber-400')}
        />
        {online ? 'Online' : 'Offline · Live updates paused'}
        {notice && <span>· {notice}</span>}
      </span>
      {online && install && (
        <button
          type="button"
          className="rounded-full bg-[#c4f86b] px-3 py-1 font-bold text-[#102116] transition hover:bg-[#d5ff85]"
          onClick={promptInstall}
        >
          Install Krikbuzz
        </button>
      )}
      {online && update && (
        <button
          type="button"
          className="rounded-full bg-white/15 px-3 py-1 font-bold text-[#c4f86b] underline underline-offset-2 hover:bg-white/25"
          onClick={() => update.postMessage('activate-update')}
        >
          Update · Reload
        </button>
      )}
    </aside>
  );
}