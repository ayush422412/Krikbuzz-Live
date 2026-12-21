import { Router } from 'express';
import { getStatus } from '../controllers/root.js';

const router = Router();

router.get('/', getStatus);

export default router;
