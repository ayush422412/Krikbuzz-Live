import type { Request, Response } from 'express';
import * as matches from '../services/matchService.ts';

export async function createMatch(req: Request, res: Response) {
  const match = await matches.createMatch(req.body);
  res.status(201).json(match);
}

export async function listMatches(req: Request, res: Response) {
  res.json(await matches.listMatches(req.query));
}

export async function getMatch(req: Request<{ id: string }>, res: Response) {
  const match = await matches.getMatch(req.params.id);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  res.json(match);
}
