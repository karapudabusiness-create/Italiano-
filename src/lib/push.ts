import { supabase } from './supabase';
import { getState } from './store';

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iOS pozwala na push tylko w aplikacji dodanej do ekranu początkowego */
export const isIosBrowserTab = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) && !(window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone);

function b64ToBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function enablePush(morning: number, evening: number) {
  if (!supabase || !getState().session) throw new Error('Zaloguj się, żeby włączyć przypomnienia.');
  if (!pushSupported()) throw new Error('Ta przeglądarka nie obsługuje powiadomień.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Nie ma zgody na powiadomienia. Włącz je w ustawieniach telefonu.');
  const { data, error } = await supabase.functions.invoke<{ key: string }>('push', { body: { action: 'key' } });
  if (error || !data?.key) throw new Error('Serwer przypomnień jest niedostępny.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(data.key) });
  const { error: e2 } = await supabase.from('push_subs').upsert({
    endpoint: sub.endpoint,
    user_id: getState().session!.user.id,
    subscription: sub.toJSON(),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    morning_hour: morning,
    evening_hour: evening,
  });
  if (e2) throw new Error(e2.message);
}

export async function updatePushHours(morning: number, evening: number) {
  const sub = await currentSubscription();
  if (!supabase || !sub) return;
  await supabase.from('push_subs').update({ morning_hour: morning, evening_hour: evening }).eq('endpoint', sub.endpoint);
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  if (supabase) await supabase.from('push_subs').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

export async function testPush() {
  if (!supabase) return;
  const { data, error } = await supabase.functions.invoke<{ sent: number; devices: number }>('push', { body: { action: 'test' } });
  if (error) throw new Error('Nie udało się wysłać.');
  return data;
}
