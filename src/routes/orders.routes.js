// CHANGE: Order API for registered students and guests, now using the ordenes and detalle_orden tables.
// WHY: Orders must be saved with pickup name, payment method (cash or transfer),
//      receipt file and an initial status of 'Pendiente'.
// NOTE: Requires the `multer` package (npm install) to receive the receipt upload.

import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { RECEIPTS_DIR } from '../config/uploads.js';
import { requireAuthApi } from '../middleware/requireAuth.js';
import { validateOrder } from '../middleware/validateOrder.js';
import { orderLimiter, statusLimiter } from '../middleware/rateLimiters.js';
import * as ordersController from '../controllers/orders.controller.js';

const router = Router();

const RECEIPT_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf'
};

// Store receipts with random UUID filenames; original client filenames are never trusted
const upload = multer({
  storage: multer.diskStorage({
    destination: RECEIPTS_DIR,
    filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}${RECEIPT_TYPES[file.mimetype] || ''}`)
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 8, fieldSize: 4 * 1024, parts: 12 },
  fileFilter: (req, file, cb) => {
    const allowed = Boolean(RECEIPT_TYPES[file.mimetype]);
    if (!allowed) {
      req.invalidReceiptType = true;
    }
    cb(null, allowed);
  }
});

// Rate limit before multer so rejected requests never write files to disk
router.post('/', orderLimiter, upload.single('comprobante'), validateOrder, ordersController.crearOrden);
router.get('/mine', requireAuthApi, ordersController.listarMisOrdenes);
router.get('/status', statusLimiter, ordersController.consultarEstadoOrdenes);

export default router;