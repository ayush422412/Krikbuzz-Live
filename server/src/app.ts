import express from 'express';
import cors from 'cors';
import { origins } from './config/origins.ts';
import { trustedProxies } from './config/trustedProxies.ts';
import helmet from 'helmet';
import { errorHandler } from './middleware/errorHandler.ts';
import { notFound } from './middleware/notFound.ts';
import rootRouter from './routes/root.ts';
import authRouter from './routes/auth.ts';
import matchesRouter from './routes/matches.ts';
import images from './routes/images.ts';
import push from './routes/push.ts';

const app = express();
const proxies = trustedProxies();
if (proxies.length) app.set('trust proxy', proxies);

app.use(helmet());
app.use(cors({ origin: origins }));
app.use('/api/images', images);
app.use(express.json());
app.use('/', rootRouter);
app.use('/api/auth', authRouter);
app.use('/api/matches', matchesRouter);
app.use('/api/push', push);
app.use(notFound);
app.use(errorHandler);

export default app;
