import type { Request, Response } from 'express';
import * as chat from '../services/chatService.ts';
import { broadcastMessage } from '../sockets/chatBroadcast.ts';

export async function sendMessage(req: Request<{ id: string }>, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  const result = await chat.sendMessage(req.params.id, req.user, req.body);
  if (!result) return res.status(404).json({ error: 'Match not found.' });
  if (result.status === 'limited') {
    res.set('Retry-After', String(result.retryAfter));
    return res.status(429).json({ error: 'Too many messages. Wait before sending again.' });
  }
  if (result.status === 'blocked') return res.status(422).json({ error: 'Please keep chat respectful. Rephrase your message.' });
  if (result.status === 'unavailable') return res.status(503).json({ error: 'Chat is temporarily unavailable.' });
  const { message } = result;
  broadcastMessage(req.socket, message);
  res.status(201).json({ message });
}

export async function chatHistory(req: Request<{ id: string }>, res: Response) {
  const history = await chat.chatHistory(req.params.id, req.query);
  if (!history) return res.status(404).json({ error: 'Match not found.' });
  res.json(history);
}
