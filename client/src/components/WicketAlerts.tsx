import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../app/store';
import { baseApi } from '../services/baseApi';

interface Preference { matchId: string; endpoint: string }
async function activeRegistration() {
  const workers = navigator.serviceWorker;
  const registration = await workers.getRegistration();
  if (registration?.active) return registration;
  // First visit: AppStatus can still be registering or installing the worker.
  let timer: number | undefined;
  try {
    return await Promise.race([
      workers.ready,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('Worker unavailable')), 12000);
      }),
    ]);
  } finally { window.clearTimeout(timer); }
}

const push = baseApi.injectEndpoints({
  endpoints: build => ({
    pushConfig: build.query<{ publicKey: string | null }, void>({ query: () => 'push/config' }),
    pushStatus: build.mutation<{ subscribed: boolean }, Preference>({
      query: body => ({ url: 'push/status', method: 'POST', body }),
    }),
    changeAlerts: build.mutation<{ subscribed: boolean }, Preference | { matchId: string; subscription: PushSubscriptionJSON }>({
      query: body => ({ url: 'push/subscribe', method: 'subscription' in body ? 'POST' : 'DELETE', body }),
    }),
  }),
});

export default function WicketAlerts({ matchId, completed = false, compact = false }: {
  matchId: string; completed?: boolean; compact?: boolean;
}) {
  const user = useSelector((state: RootState) => state.auth.user);
  if (user?.role !== 'fan') return null;
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    return compact ? null : <p className="text-sm">Wicket alerts aren’t supported by this browser.</p>;
  }
  return <PreferenceControl key={user.id + ':' + matchId} matchId={matchId} completed={completed} compact={compact} />;
}

function PreferenceControl({ matchId, completed, compact }: { matchId: string; completed: boolean; compact: boolean }) {
  const config = push.usePushConfigQuery();
  const key = config.data?.publicKey;
  const [check] = push.usePushStatusMutation();
  const [change] = push.useChangeAlertsMutation();
  const [manager, setManager] = useState<PushManager>();
  const [permission, setPermission] = useState(Notification.permission);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    async function load() {
      setBusy(true);
      setMessage('');
      setPermission(Notification.permission);
      let failure = 'The notification service didn’t start. Reload this page and try again.';
      try {
        const registration = await activeRegistration();
        if (!registration?.active || !registration.pushManager) throw new Error();
        failure = 'Your browser couldn’t read notification settings. Check site permissions.';
        const device = await registration.pushManager.getSubscription();
        const expired = device?.expirationTime != null && device.expirationTime <= Date.now();
        if (!current) return;
        failure = 'Couldn’t check your subscription with the server. Check your connection and retry.';
        const enabled = device && !expired && (await check({ matchId, endpoint: device.endpoint }).unwrap()).subscribed;
        if (current) {
          setManager(registration.pushManager);
          setActive(!!enabled);
          setMessage(expired ? 'Subscription expired. Subscribe again.' : '');
        }
      } catch {
        if (current) {
          setManager(undefined);
          setMessage(failure);
        }
      } finally { if (current) setBusy(false); }
    }
    void load();
    return () => { current = false; };
  }, [matchId, check, attempt]);

  async function toggle() {
    if (busy || !manager) return;
    setBusy(true);
    setMessage('');
    try {
      if (!active) {
        const choice = await Notification.requestPermission();
        setPermission(choice);
        if (choice !== 'granted' || !key) {
          setMessage('Notifications were not enabled.');
          return;
        }
      }
      let device = await manager.getSubscription();
      if (active) {
        if (!device) {
          setActive(false);
          setMessage('Subscription expired.');
          return;
        }
        // The same browser subscription can still serve other matches.
        const result = await change({ matchId, endpoint: device.endpoint }).unwrap();
        if (result.subscribed !== false) throw new Error();
        setActive(false);
        setMessage('Unsubscribed from this match.');
      } else if (key) {
        if (device?.expirationTime != null && device.expirationTime <= Date.now()) {
          await device.unsubscribe();
          device = null;
        }
        device ??= await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        const result = await change({ matchId, subscription: device.toJSON() }).unwrap();
        if (result.subscribed !== true) throw new Error();
        setActive(true);
      }
    } catch {
      setPermission(Notification.permission);
      setMessage('Couldn’t update wicket alerts. Please try again.');
    } finally { setBusy(false); }
  }

  if (completed && !active && !message) return null;
  return (
    <section className={compact ? 'wicket-alerts-compact' : 'panel flex flex-wrap items-center justify-between gap-3 text-sm'} aria-label="Wicket alerts">
      {!compact && <div role="status">
          <strong>Wicket alerts · {busy ? 'Checking…' : active ? 'Subscribed' : 'Off'}</strong>
          <p>{permission === 'denied' ? 'Permission denied. Check your browser settings.'
            : permission === 'granted' ? 'Notifications allowed in this browser.'
            : 'Your browser may ask for permission when you subscribe.'}</p>
          {message && <p>{message}</p>}
          {!key && !active && !config.isFetching && <p>Wicket alerts are currently unavailable.</p>}
        </div>}
      <button type="button" className={(compact ? 'wicket-alerts-button ' : '') + 'min-h-11 rounded-xl border px-4 font-semibold disabled:opacity-50'}
        aria-label={active ? 'Turn off wicket alerts for this match' : 'Turn on wicket alerts for this match'}
        aria-pressed={active}
        title={message || (active ? 'Wicket alerts are on' : 'Get notified when a wicket falls')}
        data-active={active}
        disabled={busy || (!!manager && !active && (completed || !key || permission === 'denied'))}
        onClick={() => manager ? void toggle() : setAttempt(value => value + 1)}>
        {compact ? <><span aria-hidden="true">{active ? '🔔' : '🔕'}</span> {busy ? 'Checking alerts…' : !manager ? 'Retry alerts' : active ? 'Wicket alerts on' : 'Wicket alerts'}</>
          : !manager && !busy ? 'Retry' : active ? 'Unsubscribe' : 'Subscribe to wicket alerts'}
      </button>
      {compact && message && <span role="status" className="block text-xs text-slate-300">{message}</span>}
      {compact && !message && !busy && !active && !config.isFetching && (!key || permission === 'denied') && (
        <span role="status" className="block text-xs text-slate-300">
          {permission === 'denied' ? 'Allow notifications in browser settings.' : 'Wicket alerts unavailable.'}
        </span>
      )}
    </section>
  );
}
