import type { Request, Response } from 'express';
import * as chat from '../services/chatService.ts';
import { broadcastMessage } from '../sockets/chatBroadcast.ts';

export async function sendMessage(req: Request<{ id: string }>, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  const message = await chat.sendMessage(req.params.id, req.user, req.body);
  if (!message) return res.status(404).json({ error: 'Match not found.' });
  broadcastMessage(req.socket, message);
  res.status(201).json({ message });
}

export async function chatHistory(req: Request<{ id: string }>, res: Response) {
  const history = await chat.chatHistory(req.params.id, req.query);
  if (!history) return res.status(404).json({ error: 'Match not found.' });
  res.json(history);
}
