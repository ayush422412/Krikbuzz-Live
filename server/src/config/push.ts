import { createECDH, ECDH } from 'node:crypto';
import { z } from 'zod';

const point = z.string().regex(/^[\w-]{87}$/).refine(key => {
  try {
    return ECDH.convertKey(key, 'prime256v1', 'base64url', 'base64url') === key;
  } catch { return false; }
});

// Never make an outbound request to an arbitrary client-supplied URL.
export const endpoint = z.string().max(2048).refine(raw => {
  try {
    const url = new URL(raw);
    return url.href === raw && url.protocol === 'https:' && !url.port && !url.username && !url.password
      && !url.hash && url.pathname.length > 1 && (
        ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(url.hostname)
        || url.hostname.endsWith('.notify.windows.com') || url.hostname.endsWith('.push.apple.com'));
  } catch { return false; }
});

export const device = z.strictObject({
  endpoint, expirationTime: z.number().nullable().optional().refine(time => time == null || time > Date.now()),
  keys: z.strictObject({ p256dh: point, auth: z.string().regex(/^[\w-]{22}$/) }),
});

export function vapid() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  if (!process.env.REDIS_URL || !publicKey || !privateKey || !subject ||
      !/^mailto:[^\s@]+@[^\s@]+$|^https:\/\/[^\s/]+(?:\/\S*)?$/.test(subject)) return;
  try {
    const pair = createECDH('prime256v1');
    pair.setPrivateKey(privateKey, 'base64url');
    if (/^[\w-]{43}$/.test(privateKey) && pair.getPublicKey('base64url') === publicKey) {
      return { publicKey, privateKey, subject };
    }
  } catch { return; }
}
