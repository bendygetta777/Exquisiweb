// CHANGE: New file. Routes of the admin module; they only connect URLs to the controller.
// WHY: SQL and validation live in admin.controller.js (MVC). Mounted at /api/admin in server.js.
import { Router } from 'express';
import { requireAdmin } from '../middleware/requireAdmin.js';
import * as adminController from '../controllers/admin.controller.js';

const router = Router();

// Every route below needs an admin session (401 without session, 403 for clients)
router.use(requireAdmin);

router.get('/orders', adminController.listarOrdenes);
router.patch('/orders/:id/status', adminController.actualizarEstadoOrden);
router.get('/orders/:id/receipt', adminController.verComprobante);

// Menu management
router.get('/menu', adminController.listarMenuAdmin);
router.post('/menu', adminController.crearPlatillo);
router.patch('/menu/:id', adminController.actualizarPlatillo);

export default router;