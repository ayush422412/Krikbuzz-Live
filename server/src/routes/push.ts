import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.ts';
import { authorize } from '../middleware/authorize.ts';
import { device, endpoint, vapid } from '../config/push.ts';
import PushSubscription from '../models/PushSubscription.ts';
import { matchIdentifier } from '../validators/matchValidator.ts';
import { resolveMatchId } from '../repositories/matchRepository.ts';

const router = Router();
const subscribe = z.strictObject({ matchId: matchIdentifier, subscription: device });
const lookup = z.strictObject({ endpoint, matchId: matchIdentifier });

router.get('/config', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ publicKey: vapid()?.publicKey ?? null });
});

router.use(authenticate, authorize('fan'));
router.post('/subscribe', async (req, res) => {
  const parsed = subscribe.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid subscription or match ID.' });
  const { matchId, subscription } = parsed.data;
  const match = await resolveMatchId(matchId);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  if (!vapid()) return res.status(503).json({ error: 'Wicket alerts are unavailable.' });
  const owner = { userId: req.user!.id, endpoint: subscription.endpoint };
  try {
    await PushSubscription.updateOne(owner, { $set: subscription.keys }, { upsert: true, runValidators: true });
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 11000)) throw error;
    if (!await PushSubscription.exists(owner)) return res.status(409).json({ error: 'Device already registered.' });
  }
  // A repeated opt-in must preserve both the original cutoff and delivery receipts.
  await PushSubscription.updateOne({ ...owner, 'matches.matchId': { $ne: match._id } },
    { $push: { matches: { matchId: match._id, since: new Date(), claimed: [] } } });
  const active = await PushSubscription.exists({ ...owner, 'matches.matchId': match._id });
  if (!active) return res.status(409).json({ error: 'Subscription changed. Try again.' });
  res.json({ subscribed: true });
});

// Keep the device URL out of query strings and access logs.
router.post('/status', async (req, res) => {
  const parsed = lookup.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid subscription or match ID.' });
  const match = await resolveMatchId(parsed.data.matchId);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  res.json({ subscribed: !!await PushSubscription.exists({
    userId: req.user!.id, endpoint: parsed.data.endpoint, 'matches.matchId': match._id,
  }) });
});

router.delete('/subscribe', async (req, res) => {
  const parsed = lookup.partial({ matchId: true }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid subscription or match ID.' });
  const owner = { userId: req.user!.id, endpoint: parsed.data.endpoint };
  if (parsed.data.matchId) {
    const match = await resolveMatchId(parsed.data.matchId);
    if (!match) return res.status(404).json({ error: 'Match not found.' });
    await PushSubscription.updateOne(owner, { $pull: { matches: { matchId: match._id } } });
  } else await PushSubscription.deleteOne(owner);
  res.json({ subscribed: false });
});

export default router;
