import { Router } from 'express';
import * as menuController from '../controllers/menu.controller.js';

const router = Router();

// Public live catalog
router.get('/', menuController.listarMenu);

export default router;
