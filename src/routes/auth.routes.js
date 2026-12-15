import { Router } from 'express';
import { validateAuth } from '../middleware/validateAuth.js';
import { loginLimiter } from '../middleware/rateLimiters.js';
import * as authController from '../controllers/auth.controller.js';

const router = Router();

// Rate limit login before validating credentials, then pass to the controller
router.post('/login', loginLimiter, validateAuth, authController.login);
router.post('/logout', authController.logout);
router.get('/me', authController.me);

export default router;