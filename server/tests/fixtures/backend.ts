import { server } from '../../server.ts';

// The parent owns this ephemeral server. Use the real shutdown handler on
// Windows too, where sending SIGTERM from another process would force exit.
process.once('disconnect', () => process.emit('SIGTERM'));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');
process.send?.(address.port);
