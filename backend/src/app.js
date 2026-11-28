import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { httpLogger } from './config/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requireTrustedOrigin } from './middleware/trusted-origin.js';
import { authRouter } from './routes/auth.routes.js';
import { healthRouter } from './routes/health.routes.js';
import { invitationRouter } from './routes/invitation.routes.js';
import { notificationRouter } from './routes/notification.routes.js';
import { userRouter } from './routes/user.routes.js';
import { workspaceRouter } from './routes/workspace.routes.js';

export const app = express();

app.disable('x-powered-by');
if (['staging', 'production'].includes(env.NODE_ENV)) app.set('trust proxy', 1);
app.use(helmet());
app.use(httpLogger);
app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser());
app.use(requireTrustedOrigin);

app.get('/api/v1', (_request, response) => {
  response.json({
    name: 'Eshflow API',
    version: 'v1',
  });
});

app.use('/api/v1/health', healthRouter);
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users/me', userRouter);
app.use('/api/v1/workspaces', workspaceRouter);
app.use('/api/v1/invitations', invitationRouter);
app.use('/api/v1/notifications', notificationRouter);
app.use(notFoundHandler);
app.use(errorHandler);
