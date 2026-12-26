import { Router, type ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { commentary, createMatch, getBalls, getMatch, listMatches, scoreboard, simulate } from '../controllers/matchController.ts';
import { authenticate } from '../middleware/authenticate.ts';
import { ask } from '../controllers/askController.ts';
import { summary } from '../controllers/summaryController.ts';
import { chatHistory, sendMessage } from '../controllers/chatController.ts';
import { authorize } from '../middleware/authorize.ts';
import { leaderboard, ownPrediction, submitPrediction } from '../controllers/predictionController.ts';
import { demoMatches, editMatch, overview, simulationStatus } from '../controllers/matchController.ts';

const router = Router();
router.get('/', listMatches);
router.get('/demo/recent', demoMatches);
router.post('/:id/ask', authenticate, ask);
router.get('/:id/chat', chatHistory);
router.post('/:id/chat', authenticate, authorize('fan'), sendMessage);
router.post('/:id/predictions', authenticate, authorize('fan'), submitPrediction);
router.get('/:id/predictions/me', authenticate, authorize('fan'), ownPrediction);
router.get('/:id/leaderboard', leaderboard);
router.get('/admin/overview', authenticate, authorize('admin'), overview);
router.patch('/:id', authenticate, authorize('admin'), editMatch);
router.get('/:id/simulate', authenticate, authorize('admin'), simulationStatus);
router.get('/:id/balls', getBalls);
router.get('/:id/commentary', commentary);
router.get('/:id/innings/:innings/summary', summary);
router.get('/:id/scoreboard', scoreboard);
router.post('/:id/simulate', authenticate, authorize('admin'), simulate);
router.get('/:id', getMatch);
router.post('/', authenticate, authorize('admin'), createMatch);

const validationError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (error instanceof ZodError) {
    return res.status(400).json({ error: error.issues[0].message });
  }
  next(error);
};
router.use(validationError);

export default router;
