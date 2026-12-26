import type { Request, Response } from 'express';
import { z } from 'zod';
import * as matches from '../services/matchService.ts';
import { getBallHistory } from '../services/deliveryService.ts';
import { getScoreboard } from '../services/scoreboardService.ts';
import { getCommentary } from '../services/commentaryService.ts';

export async function demoMatches(_req: Request, res: Response) {
  res.json(await matches.demoMatches());
}

export async function commentary(req: Request<{ id: string }>, res: Response) {
  const page = await getCommentary(req.params.id, req.query);
  if (!page) return res.status(404).json({ error: 'Match not found.' });
  res.json(page);
}

export async function scoreboard(req: Request<{ id: string }>, res: Response) {
  const board = await getScoreboard(req.params.id);
  if (!board) return res.status(404).json({ error: 'Match not found.' });
  res.json(board);
}

export async function editMatch(req: Request<{ id: string }>, res: Response) {
  const result = await matches.editMatch(req.params.id, req.body);
  if (!result) return res.status(404).json({ error: 'Match not found.' });
  if (result === 'locked') return res.status(409).json({ error: 'Format and player names are locked after play starts.' });
  if (result === 'conflict') return res.status(409).json({ error: 'Match changed. Reload before editing.' });
  res.json(result);
}

export async function simulationStatus(req: Request<{ id: string }>, res: Response) {
  const result = await matches.simulationStatus(req.params.id);
  if (!result) return res.status(404).json({ error: 'Match not found.' });
  res.json(result);
}

export async function overview(_req: Request, res: Response) {
  res.json(await matches.overview());
}

export async function simulate(req: Request<{ id: string }>, res: Response) {
  const { action } = z.strictObject({ action: z.enum(['start', 'pause', 'resume', 'stop']).default('start') })
    .parse(req.body ?? {});
  const result = await matches.simulateMatch(req.params.id, action);
  if (!result) return res.status(404).json({ error: 'Match not found.' });
  if (result.state === 'completed') return res.status(409).json({ error: 'Match already completed.' });
  if (result.state === 'conflict') return res.status(409).json({ error: 'Action unavailable for current simulator state.' });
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
