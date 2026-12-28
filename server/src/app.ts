import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cors, { CorsOptions } from 'cors';
import { env, getAllowedOrigins } from './config/env';
import { globalLimiter } from './middleware/rateLimiter';
import { noStoreCacheControl } from './middleware/cacheControl';
import { errorHandler } from './middleware/errorHandler';
import { AppError } from './utils/AppError';

import authRoutes from './routes/authRoutes';
import publicRoutes from './routes/publicRoutes';
import adminRoutes from './routes/adminRoutes';

const app = express();

// 1. Security & Proxy configuration
app.disable('x-powered-by');
app.set('trust proxy', env.TRUST_PROXY_HOPS);

// 2. HTTP Security Headers
app.use(helmet());

// 3. Compression
app.use(compression());

// 4. Body parser (100kb limit)
app.use(express.json({ limit: '100kb' }));

// 5. CORS configuration
const allowedOrigins = getAllowedOrigins();

const corsOptions: CorsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no Origin header (curl, health checks, mobile, same-origin)
    if (!origin) {
      return callback(null, true);
    }

    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(new AppError(403, 'Origin not allowed'));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
  credentials: false,
  maxAge: 600,
};

app.use(cors(corsOptions));

// 6. Health check endpoint (Registered BEFORE global limiter; zero DB, zero auth, no-store)
app.get('/api/health', noStoreCacheControl, (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    status: 'ok',
    uptime: process.uptime(),
  });
});

// 7. Global Rate Limiter on /api (skips /api/health)
app.use('/api', globalLimiter);

// 8. Application Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', publicRoutes);

// 9. 404 Handler
app.use((_req: Request, _res: Response, next: NextFunction) => {
  next(new AppError(404, 'Route not found'));
});

// 10. Centralized Error Handler
app.use(errorHandler);

export default app;
