import type { Server } from 'node:http';

const entry = new URL('../../dist/server.js', import.meta.url);
const { server } = await import(entry.href) as { server: Server };
process.once('disconnect', () => process.emit('SIGTERM'));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');
process.send?.(address.port);
