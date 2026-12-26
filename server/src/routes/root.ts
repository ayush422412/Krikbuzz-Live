import { Router } from 'express';
import { globalLeaderboard } from '../controllers/predictionController.ts';
import { getHealth, getRealtimeHealth, getStatus } from '../controllers/root.ts';

const router = Router();

router.get('/', getStatus);
router.get('/api/leaderboard', globalLeaderboard);
router.get('/api/health', getHealth);
router.get('/api/health/realtime', getRealtimeHealth);

export default router;
