import { Router } from 'express';
import { validateAuth } from '../middleware/validateAuth.js';
import * as authController from '../controllers/auth.controller.js';

const router = Router();

// Validate email and password before hitting the controller
router.post('/login', validateAuth, authController.login);
router.post('/logout', authController.logout);

export default router;