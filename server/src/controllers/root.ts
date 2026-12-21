import type { Request, Response } from 'express';

export function getStatus(_req: Request, res: Response) {
  res.send('Krikbuzz Live backend is running.');
}

export function getHealth(_req: Request, res: Response) {
  res.json({ status: 'ok' });
}
