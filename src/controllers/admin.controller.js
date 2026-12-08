// CHANGE: New file. Controller of the admin module: list orders and update their status.
// WHY: Keeps SQL and validation out of the routes (MVC). Every error is passed on with `return next(error)`.
import path from 'node:path';
import pool from '../config/db.js';
import { RECEIPTS_DIR } from '../config/uploads.js';

// Same five values as the ENUM of ordenes.estado
const ESTADOS_VALIDOS = ['Pendiente', 'En preparación', 'Listo', 'Entregado', 'Cancelado'];

// GET /api/admin/orders - every order with the dishes requested (articulos array), newest first
export async function listarOrdenes(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT o.id_orden, o.folio, o.id_usuario, u.nombre AS cliente, o.nombre_recoge, o.metodo_pago,
              o.comprobante_ruta, o.total, o.estado, o.fecha_hora,
              d.id_detalle, d.id_platillo, p.nombre AS platillo, d.cantidad, d.precio_unitario, d.subtotal
         FROM ordenes o
         LEFT JOIN usuario u ON u.id_usuario = o.id_usuario
         LEFT JOIN detalle_orden d ON d.id_orden = o.id_orden
         LEFT JOIN platillo p ON p.id_platillo = d.id_platillo
        ORDER BY o.fecha_hora DESC, o.id_orden DESC, d.id_detalle ASC`
    );

    // One row per dish: group them by order
    const ordenes = new Map();
    for (const row of rows) {
      if (!ordenes.has(row.id_orden)) {
        ordenes.set(row.id_orden, {
          id_orden: row.id_orden,
          folio: row.folio,
          id_usuario: row.id_usuario,
          cliente: row.cliente,
          nombre_recoge: row.nombre_recoge,
          metodo_pago: row.metodo_pago,
          comprobante_ruta: row.comprobante_ruta,
          total: Number(row.total),
          estado: row.estado,
          fecha_hora: row.fecha_hora,
          articulos: []
        });
      }
      if (row.id_detalle !== null) {
        ordenes.get(row.id_orden).articulos.push({
          id_platillo: row.id_platillo,
          platillo: row.platillo,
          cantidad: row.cantidad,
          precio_unitario: Number(row.precio_unitario),
          subtotal: Number(row.subtotal)
        });
      }
    }

    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, ordenes: [...ordenes.values()] });
  } catch (error) {
    return next(error);
  }
}

// PATCH /api/admin/orders/:id/status - body { estado }
export async function actualizarEstadoOrden(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ ok: false, message: 'El id de la orden debe ser un entero positivo.' });
    }

    const estado = req.body?.estado;
    if (!ESTADOS_VALIDOS.includes(estado)) {
      return res.status(400).json({
        ok: false,
        message: `Estado no válido. Usa uno de: ${ESTADOS_VALIDOS.join(', ')}.`
      });
    }

    const [result] = await pool.execute('UPDATE ordenes SET estado = ? WHERE id_orden = ?', [estado, id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ ok: false, message: 'Orden no encontrada.' });
    }
    return res.json({ ok: true, message: 'Estado actualizado.', orden: { id_orden: id, estado } });
  } catch (error) {
    return next(error);
  }
}

// GET /api/admin/orders/:id/receipt - the uploaded transfer receipt of an order
// (extra route: the receipt folder is private, so only admins can open the file)
export async function verComprobante(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ ok: false, message: 'El id de la orden debe ser un entero positivo.' });
    }

    const [rows] = await pool.execute('SELECT comprobante_ruta FROM ordenes WHERE id_orden = ?', [id]);
    if (!rows[0] || !rows[0].comprobante_ruta) {
      return res.status(404).json({ ok: false, message: 'Esta orden no tiene comprobante.' });
    }

    res.set('Cache-Control', 'private, no-store');
    // basename guards against any folder path stored in the column
    const file = path.join(RECEIPTS_DIR, path.basename(rows[0].comprobante_ruta));
    return res.sendFile(file, (err) => {
      if (err) next(err.code === 'ENOENT' ? Object.assign(new Error('missing'), { status: 404 }) : err);
    });
  } catch (error) {
    return next(error);
  }
}