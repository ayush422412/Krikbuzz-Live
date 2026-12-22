import type { Request, Response } from 'express';
import * as matches from '../services/matchService.ts';
import { getBallHistory } from '../services/deliveryService.ts';
import { getScoreboard } from '../services/scoreboardService.ts';

export async function scoreboard(req: Request<{ id: string }>, res: Response) {
  const board = await getScoreboard(req.params.id);
  if (!board) return res.status(404).json({ error: 'Match not found.' });
  res.json(board);
}

export async function simulate(req: Request<{ id: string }>, res: Response) {
  const result = await matches.simulateMatch(req.params.id);
  if (!result) return res.status(404).json({ error: 'Match not found.' });
  if (result.state === 'completed') return res.status(409).json({ error: 'Match already completed.' });
  res.status(result.state === 'scheduled' ? 202 : 200).json(result);
}

export async function getBalls(req: Request<{ id: string }>, res: Response) {
  const history = await getBallHistory(req.params.id, req.query);
  if (!history) return res.status(404).json({ error: 'Match not found.' });
  res.json(history);
}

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
