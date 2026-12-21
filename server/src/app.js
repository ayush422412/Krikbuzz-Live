import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import rootRouter from './routes/root.js';

const app = express();
const defaultOrigins = process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173';
const origins = (process.env.CORS_ORIGINS ?? defaultOrigins)
  .split(',').map((origin) => origin.trim()).filter(Boolean);

app.use(helmet());
app.use(cors({ origin: origins }));
app.use(express.json());
app.use('/', rootRouter);
app.use(notFound);
app.use(errorHandler);

export default app;
