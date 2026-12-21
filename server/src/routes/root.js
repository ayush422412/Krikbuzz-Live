import { Router } from 'express';
import { getHealth, getStatus } from '../controllers/root.js';

const router = Router();

router.get('/', getStatus);
router.get('/api/health', getHealth);

export default router;
