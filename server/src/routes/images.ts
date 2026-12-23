import { directory, saveImage } from '../services/imageStorage.ts';
import { Router, raw } from 'express';
import { authenticate } from '../middleware/authenticate.ts';
import { authorize } from '../middleware/authorize.ts';
import { imageRef } from '../validators/matchValidator.ts';
import Match from '../models/Match.ts';

const router = Router();
const formats = ['image/jpeg', 'image/png', 'image/webp'];

router.post('/', authenticate, authorize('admin'), raw({ type: formats, limit: '2mb', inflate: false }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body)) return res.status(415).json({ error: 'Choose JPEG, PNG or WebP.' });
    const url = await saveImage(req.body, req.get('Content-Type')?.split(';')[0].toLowerCase() ?? '');
    if (!url) return res.status(400).json({ error: 'Invalid or oversized image.' });
    res.status(201).json({ url });
  });

router.get('/:name', async (req, res) => {
  const url = '/api/images/' + req.params.name;
  if (!imageRef.safeParse(url).success || !await Match.exists({ $or: [
    { 'teamA.logoUrl': url }, { 'teamB.logoUrl': url },
    { 'teamA.players.imageUrl': url }, { 'teamB.players.imageUrl': url },
  ] })) return res.sendStatus(404);
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.sendFile(req.params.name, { root: directory(), maxAge: 0 });
});

export default router;
