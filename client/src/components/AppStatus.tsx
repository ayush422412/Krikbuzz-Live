import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

type Position = { x: number; y: number };
const positionKey = 'krikbuzz-status-position';

function readPosition(): Position | null {
  try {
    const value = JSON.parse(localStorage.getItem(positionKey) ?? 'null');
    return value && Number.isFinite(value.x) && Number.isFinite(value.y) ? value : null;
  } catch { return null; }
}

function MovableStatus({ children }: { children: ReactNode }) {
  const element = useRef<HTMLElement>(null);
  const drag = useRef<{ pointer: number; dx: number; dy: number } | null>(null);
  const [position, setPosition] = useState<Position | null>(readPosition);

  function clamp(point: Position): Position {
    const rect = element.current?.getBoundingClientRect();
    return {
      x: Math.max(8, Math.min(point.x, window.innerWidth - (rect?.width ?? 0) - 8)),
      y: Math.max(8, Math.min(point.y, window.innerHeight - (rect?.height ?? 0) - 8)),
    };
  }

  useEffect(() => {
    if (position) {
      try { localStorage.setItem(positionKey, JSON.stringify(position)); } catch { /* storage unavailable */ }
    }
  }, [position]);

  useEffect(() => {
    function fit() {
      setPosition(previous => {
        if (!previous) return previous;
        const next = clamp(previous);
        return next.x === previous.x && next.y === previous.y ? previous : next;
      });
    }
    fit();
    const observer = new ResizeObserver(fit);
    if (element.current) observer.observe(element.current);
    window.addEventListener('resize', fit);
    return () => { observer.disconnect(); window.removeEventListener('resize', fit); };
  }, []);

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !element.current) return;
    const rect = element.current.getBoundingClientRect();
    drag.current = { pointer: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    setPosition(clamp({ x: event.clientX - drag.current.dx, y: event.clientY - drag.current.dy }));
  }
  function end() { drag.current = null; }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const directions: Record<string, Position> = {
      ArrowLeft: { x: -20, y: 0 }, ArrowRight: { x: 20, y: 0 },
      ArrowUp: { x: 0, y: -20 }, ArrowDown: { x: 0, y: 20 },
    };
    const delta = directions[event.key];
    const rect = element.current?.getBoundingClientRect();
    if (!delta || !rect) return;
    event.preventDefault();
    setPosition(clamp({ x: rect.left + delta.x, y: rect.top + delta.y }));
  }
  return (
    <aside ref={element} aria-label="Application status"
      className="app-status-float"
      style={position ? { left: position.x, top: position.y, right: 'auto', bottom: 'auto' } : undefined}>
      <button type="button" className="app-status-grip" aria-label="Move status control. Use arrow keys to reposition."
        title="Drag to move" onPointerDown={start} onPointerMove={move}
        onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={keyboard}>
        <svg width="16" height="20" viewBox="0 0 16 20" fill="currentColor" aria-hidden="true">
          {[5, 10, 15].map(y => <g key={y}><circle cx="5" cy={y} r="1.5" /><circle cx="11" cy={y} r="1.5" /></g>)}
        </svg>
      </button>
      {children}
    </aside>
  );
}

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
    <MovableStatus>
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
          className="app-status-install"
          onClick={promptInstall}
        >
          Install Krikbuzz
        </button>
      )}
      {online && update && (
        <button
          type="button"
          className="app-status-update"
          onClick={() => update.postMessage('activate-update')}
        >
          Update · Reload
        </button>
      )}
    </MovableStatus>
  );
}
