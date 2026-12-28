import { Router } from 'express';
import { login, logout, verify } from '../controllers/authController';
import { authGuard } from '../middleware/authGuard';
import { authLimiter } from '../middleware/rateLimiter';
import { noStoreCacheControl } from '../middleware/cacheControl';
import { validate } from '../middleware/validate';
import { loginSchema } from '../validators/authSchemas';

const router = Router();

// Apply no-store to all auth routes
router.use(noStoreCacheControl);

router.post('/login', authLimiter, validate({ body: loginSchema }), login);
router.post('/logout', logout);
router.get('/verify', authGuard, verify);

export default router;
