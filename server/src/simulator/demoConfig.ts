import { z } from 'zod';

const config = z.object({
  DEMO_ALWAYS_RUNNING: z.enum(['false', 'true']).default('false'),
  DEMO_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1).max(86400000).default(60000),
  DEMO_DELIVERY_INTERVAL_MS: z.coerce.number().int().min(500).max(2800).default(2800),
});

export function demoConfig(env: NodeJS.ProcessEnv = process.env) {
  const values = config.parse(env);
  return {
    always: values.DEMO_ALWAYS_RUNNING === 'true',
    idleMs: values.DEMO_IDLE_TIMEOUT_MS,
    intervalMs: values.DEMO_DELIVERY_INTERVAL_MS,
  };
}
export type DemoConfig = ReturnType<typeof demoConfig>;
