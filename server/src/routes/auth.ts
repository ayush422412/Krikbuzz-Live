import { Router } from 'express';
import { adminTest, login, me, signup } from '../controllers/authController.ts';
import { authenticate } from '../middleware/authenticate.ts';
import { authorize } from '../middleware/authorize.ts';

const router = Router();
router.post('/signup', signup);
router.post('/login', login);
router.get('/me', authenticate, authorize('fan', 'admin'), me);
router.get('/admin-test', authenticate, authorize('admin'), adminTest);

export default router;
