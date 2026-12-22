import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { errorHandler } from './middleware/errorHandler.ts';
import { notFound } from './middleware/notFound.ts';
import rootRouter from './routes/root.ts';
import authRouter from './routes/auth.ts';
import matchesRouter from './routes/matches.ts';

const app = express();
const defaultOrigins = process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173';
const origins = (process.env.CORS_ORIGINS ?? defaultOrigins)
  .split(',').map((origin) => origin.trim()).filter(Boolean);

app.use(helmet());
app.use(cors({ origin: origins }));
app.use(express.json());
app.use('/', rootRouter);
app.use('/api/auth', authRouter);
app.use('/api/matches', matchesRouter);
app.use(notFound);
app.use(errorHandler);

export default app;
