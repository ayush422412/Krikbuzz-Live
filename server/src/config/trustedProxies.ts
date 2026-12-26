import { isIP } from 'node:net';

export function trustedProxies(value = process.env.TRUST_PROXY) {
  if (!value?.trim()) return [];
  return value.split(',').map(part => {
    const entry = part.trim();
    const [address, prefix, extra] = entry.split('/');
    const version = isIP(address);
    const max = version === 4 ? 32 : 128;
    if (!version || extra !== undefined || (prefix !== undefined &&
        (!/^\d+$/.test(prefix) || Number(prefix) < 1 || Number(prefix) > max))) {
      throw new Error('TRUST_PROXY must contain explicit proxy IP addresses or CIDR ranges.');
    }
    return entry;
  });
}
