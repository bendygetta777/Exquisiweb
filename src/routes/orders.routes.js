// CHANGE: Order API for registered students and guests, now using the ordenes and detalle_orden tables.
// WHY: Orders must be saved with pickup name, payment method (cash or transfer),
//      receipt file and an initial status of 'Pendiente'.
// NOTE: Requires the `multer` package (npm install) to receive the receipt upload.

import fs from 'node:fs';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import pool from '../config/db.js';
import { RECEIPTS_DIR } from '../config/uploads.js';
import { requireAuthApi } from '../middleware/requireAuth.js';
import { validateOrder } from '../middleware/validateOrder.js';
import * as ordersController from '../controllers/orders.controller.js';  // CHANGE: Import the orders controller to handle order creation and retrieval.

const router = Router();

const PAYMENT_METHODS = ['efectivo', 'transferencia'];
const MAX_ITEMS = 30;
const MAX_QTY = 20;
const RECEIPT_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };
const FOLIO_PATTERN = /^EXQ-[A-Z0-9]{4,14}$/;
const ER_DUP_ENTRY = 1062;

// Receipts are saved with a random name; the original file name is never trusted
const upload = multer({
  storage: multer.diskStorage({
    destination: RECEIPTS_DIR,
    filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}${RECEIPT_TYPES[file.mimetype] || ''}`)
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const allowed = Boolean(RECEIPT_TYPES[file.mimetype]);
    if (!allowed) {
      req.invalidReceiptType = true;
    }
    cb(null, allowed);
  }
});

// Random folio such as EXQ-7K2M9QXA
function generarFolio() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const chars = Array.from(crypto.randomBytes(8), (byte) => alphabet[byte % alphabet.length]);
  return `EXQ-${chars.join('')}`;
}

// POST /api/orders - record an order from a registered student (session) or a guest.
// multipart/form-data: nombre_recoge, metodo_pago, folio (optional), items (JSON [{id_platillo, cantidad}]),
// comprobante (JPG/PNG/WEBP/PDF, required for transfer)
router.post('/', upload.single('comprobante'), validateOrder, ordersController.crearOrden, async (req, res, next) => {
  const nombreRecoge = typeof req.body.nombre_recoge === 'string' ? req.body.nombre_recoge.trim() : '';
  const metodoPago = req.body.metodo_pago;
  // The checkout page shows a folio before sending; use it when valid, otherwise create one here
  let folio = typeof req.body.folio === 'string' && FOLIO_PATTERN.test(req.body.folio) ? req.body.folio : generarFolio();

  let items;
  try {
    items = JSON.parse(req.body.items);
  } catch {
    items = null;
  }

  // Do not keep an uploaded receipt when the order is rejected or paid in cash
  res.on('finish', () => {
    if (req.file && (res.statusCode >= 400 || metodoPago !== 'transferencia')) {
      fs.unlink(req.file.path, () => {});
    }
  });

  const fail = (message) => res.status(400).json({ ok: false, message });
  if (!nombreRecoge || nombreRecoge.length > 80) {
    return fail('Indica el nombre de quien recogerá el pedido (máximo 80 caracteres).');
  }
  if (!PAYMENT_METHODS.includes(metodoPago)) {
    return fail('Elige un método de pago válido: efectivo o transferencia.');
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS
      || !items.every((i) => Number.isInteger(i?.id_platillo) && Number.isInteger(i?.cantidad) && i.cantidad >= 1 && i.cantidad <= MAX_QTY)) {
    return fail('El pedido debe incluir al menos un platillo con cantidad válida.');
  }
  if (metodoPago === 'transferencia' && !req.file) {
    return fail('Sube el comprobante de transferencia (JPG, PNG, WEBP o PDF de hasta 5 MB).');
  }

  const connection = await pool.getConnection();
  try {
    // Prices always come from the database, never from the client
    const ids = [...new Set(items.map((i) => i.id_platillo))];
    const [dishes] = await connection.query(
      'SELECT id_platillo, precio FROM platillo WHERE disponible = TRUE AND id_platillo IN (?)',
      [ids]
    );
    const byId = new Map(dishes.map((d) => [d.id_platillo, d]));
    if (ids.some((id) => !byId.has(id))) {
      return fail('Alguno de los platillos ya no está disponible.');
    }

    let total = 0;
    const lines = items.map((i) => {
      const precio = Number(byId.get(i.id_platillo).precio);
      const subtotal = precio * i.cantidad;
      total += subtotal;
      return [i.id_platillo, i.cantidad, precio, subtotal];
    });

    await connection.beginTransaction();
    // Only a client session is linked to the order; guests (and admins) are saved with id_usuario NULL
    const idUsuario = req.session?.user?.rol === 'cliente' ? req.session.user.id_usuario : null;
    const comprobante = metodoPago === 'transferencia' ? req.file.filename : null;

    let idOrden;
    for (let attempt = 0; ; attempt += 1) {
      try {
        const [order] = await connection.execute(
          `INSERT INTO ordenes (folio, id_usuario, nombre_recoge, metodo_pago, comprobante_ruta, total)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [folio, idUsuario, nombreRecoge, metodoPago, comprobante, total]
        );
        idOrden = order.insertId;
        break;
      } catch (err) {
        // The folio must be unique: if it is taken, try again with a new one
        if (err.errno !== ER_DUP_ENTRY || attempt >= 3) throw err;
        folio = generarFolio();
      }
    }

    for (const [idPlatillo, cantidad, precio, subtotal] of lines) {
      await connection.execute(
        'INSERT INTO detalle_orden (id_orden, id_platillo, cantidad, precio_unitario, subtotal) VALUES (?, ?, ?, ?, ?)',
        [idOrden, idPlatillo, cantidad, precio, subtotal]
      );
    }
    await connection.commit();
    return res.status(201).json({
      ok: true,
      message: 'Pedido registrado.',
      orden: { id_orden: idOrden, folio, estado: 'Pendiente', total, fecha_hora: new Date().toISOString() }
    });
  } catch (err) {
    await connection.rollback().catch(() => {});
    return next(err);
  } finally {
    connection.release();
  }
});

// GET /api/orders/mine - order history of the logged-in student, newest first
router.get('/mine', requireAuthApi, ordersController.listarMisOrdenes, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT o.id_orden, o.folio, o.nombre_recoge, o.metodo_pago, o.comprobante_ruta, o.total, o.estado, o.fecha_hora,
              p.nombre AS platillo, d.cantidad
         FROM ordenes o
         LEFT JOIN detalle_orden d ON d.id_orden = o.id_orden
         LEFT JOIN platillo p ON p.id_platillo = d.id_platillo
        WHERE o.id_usuario = ?
        ORDER BY o.fecha_hora DESC, o.id_orden DESC, d.id_detalle ASC`,
      [req.session.user.id_usuario]
    );

    const ordenes = new Map();
    for (const row of rows) {
      if (!ordenes.has(row.id_orden)) {
        ordenes.set(row.id_orden, {
          folio: row.folio,
          fecha_hora: row.fecha_hora,
          nombre_recoge: row.nombre_recoge,
          metodo_pago: row.metodo_pago,
          tiene_comprobante: Boolean(row.comprobante_ruta),
          estado: row.estado,
          total: Number(row.total),
          articulos: []
        });
      }
      if (row.platillo) ordenes.get(row.id_orden).articulos.push({ nombre: row.platillo, cantidad: row.cantidad });
    }

    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, ordenes: [...ordenes.values()] });
  } catch (err) {
    return next(err);
  }
});

// GET /api/orders/status?folios=EXQ-AAA,EXQ-BBB - current status only, no personal data.
// Guests have no account, so their browser remembers the folios and asks for the status.
router.get('/status', ordersController.consultarEstadoOrdenes,async (req, res, next) => {
  const folios = String(req.query.folios || '')
    .split(',')
    .filter((folio) => FOLIO_PATTERN.test(folio))
    .slice(0, 20);
  if (folios.length === 0) {
    return res.json({ ok: true, ordenes: [] });
  }
  try {
    const [rows] = await pool.query('SELECT folio, estado FROM ordenes WHERE folio IN (?)', [folios]);
    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, ordenes: rows });
  } catch (err) {
    return next(err);
  }
});

export default router;