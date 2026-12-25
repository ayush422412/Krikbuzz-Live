import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../app/store';
import { baseApi } from '../services/baseApi';

interface Preference { matchId: string; endpoint: string }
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

export default function WicketAlerts({ matchId, completed = false }: { matchId: string; completed?: boolean }) {
  const user = useSelector((state: RootState) => state.auth.user);
  if (user?.role !== 'fan') return null;
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    return <p className="text-sm">Wicket alerts aren’t supported by this browser.</p>;
  }
  return <PreferenceControl key={user.id + ':' + matchId} matchId={matchId} completed={completed} />;
}

function PreferenceControl({ matchId, completed }: { matchId: string; completed: boolean }) {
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
      setPermission(Notification.permission);
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (!registration?.active || !registration.pushManager) throw new Error();
        const device = await registration.pushManager.getSubscription();
        const expired = device?.expirationTime != null && device.expirationTime <= Date.now();
        const enabled = device && !expired && (await check({ matchId, endpoint: device.endpoint }).unwrap()).subscribed;
        if (current) {
          setManager(registration.pushManager);
          setActive(!!enabled);
          setMessage(expired ? 'Subscription expired. Subscribe again.' : '');
        }
      } catch {
        if (current) {
          setManager(undefined);
          setMessage('Couldn’t check wicket alerts. Try again when the app is ready.');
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
    <section className="panel flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Wicket alerts">
      <div role="status">
        <strong>Wicket alerts · {busy ? 'Checking…' : active ? 'Subscribed' : 'Off'}</strong>
        <p>{permission === 'denied' ? 'Permission denied. Check your browser settings.'
          : permission === 'granted' ? 'Notifications allowed in this browser.'
          : 'Your browser may ask for permission when you subscribe.'}</p>
        {message && <p>{message}</p>}
        {!key && !active && !config.isFetching && <p>Wicket alerts are currently unavailable.</p>}
      </div>
      <button type="button" className="min-h-11 rounded-xl border px-4 font-semibold disabled:opacity-50"
        disabled={busy || (!!manager && !active && (completed || !key || permission === 'denied'))}
        onClick={() => manager ? void toggle() : setAttempt(value => value + 1)}>
        {!manager && !busy ? 'Retry' : active ? 'Unsubscribe' : 'Subscribe to wicket alerts'}
      </button>
    </section>
  );
}
