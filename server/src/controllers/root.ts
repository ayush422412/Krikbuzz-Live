import type { Request, Response } from 'express';

export function getStatus(_req: Request, res: Response) {
  res.send('Krikbuzz Live backend is running.');
}

export function getHealth(_req: Request, res: Response) {
  res.json({ status: 'ok' });
}

export function getRealtimeHealth(req: Request, res: Response) {
  const available: (() => boolean) | undefined = req.app.locals.realtimeAvailable;
  const healthy = available?.() ?? false;
  res.set('Cache-Control', 'no-store').status(healthy ? 200 : 503)
    .json({ status: healthy ? 'ok' : 'degraded' });
}
