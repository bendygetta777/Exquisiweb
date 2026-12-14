// Orders controller: transactional order creation, customer history and guest folio status lookup
import fs from 'node:fs';
import crypto from 'node:crypto';
import pool from '../config/db.js';

const FOLIO_PATTERN = /^EXQ-[A-Z0-9]{4,14}$/;
const ER_DUP_ENTRY = 1062;

function generarFolio() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const chars = Array.from(crypto.randomBytes(8), (byte) => alphabet[byte % alphabet.length]);
  return `EXQ-${chars.join('')}`;
}

async function removeUploadedReceipt(file) {
  if (file?.path) {
    await fs.promises.unlink(file.path).catch(() => {});
  }
}

// POST /api/orders
export async function crearOrden(req, res, next) {
  const { nombreRecoge, metodoPago, items, folio: clientFolio } = req.validatedOrder;
  let folio = clientFolio || generarFolio();

  const connection = await pool.getConnection();
  try {
    // Always fetch dish prices from the database; never trust client-submitted prices
    const ids = [...new Set(items.map((item) => item.id_platillo))];
    const [dishes] = await connection.query(
      'SELECT id_platillo, precio FROM platillo WHERE disponible = TRUE AND id_platillo IN (?)',
      [ids]
    );

    const byId = new Map(dishes.map((dish) => [dish.id_platillo, dish]));
    if (ids.some((id) => !byId.has(id))) {
      await removeUploadedReceipt(req.file);
      return res.status(400).json({ ok: false, message: 'Alguno de los platillos ya no está disponible.' });
    }

    let total = 0;
    const lines = items.map((item) => {
      const precio = Number(byId.get(item.id_platillo).precio);
      const subtotal = Number((precio * item.cantidad).toFixed(2));
      total = Number((total + subtotal).toFixed(2));
      return [item.id_platillo, item.cantidad, precio, subtotal];
    });

    await connection.beginTransaction();

    // Link authenticated student accounts; save guest orders with id_usuario NULL
    const idUsuario = req.session?.user?.rol === 'cliente' ? req.session.user.id_usuario : null;
    const comprobante = metodoPago === 'transferencia' && req.file ? req.file.filename : null;

    let idOrden;
    for (let attempt = 0; ; attempt += 1) {
      try {
        const [orderResult] = await connection.execute(
          `INSERT INTO ordenes (folio, id_usuario, nombre_recoge, metodo_pago, comprobante_ruta, total)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [folio, idUsuario, nombreRecoge, metodoPago, comprobante, total]
        );
        idOrden = orderResult.insertId;
        break;
      } catch (err) {
        if (err.errno !== ER_DUP_ENTRY || attempt >= 3) {
          throw err;
        }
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
      orden: {
        id_orden: idOrden,
        folio,
        estado: 'Pendiente',
        total,
        fecha_hora: new Date().toISOString()
      }
    });
  } catch (error) {
    await connection.rollback().catch(() => {});
    await removeUploadedReceipt(req.file);
    return next(error);
  } finally {
    connection.release();
  }
}

// GET /api/orders/mine
export async function listarMisOrdenes(req, res, next) {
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
      if (row.platillo) {
        ordenes.get(row.id_orden).articulos.push({
          nombre: row.platillo,
          cantidad: row.cantidad
        });
      }
    }

    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, ordenes: [...ordenes.values()] });
  } catch (error) {
    return next(error);
  }
}

// GET /api/orders/status
export async function consultarEstadoOrdenes(req, res, next) {
  try {
    const folios = String(req.query.folios || '')
      .split(',')
      .filter((folio) => FOLIO_PATTERN.test(folio))
      .slice(0, 20);

    if (folios.length === 0) {
      return res.json({ ok: true, ordenes: [] });
    }

    const [rows] = await pool.query(
      'SELECT folio, estado FROM ordenes WHERE folio IN (?)',
      [folios]
    );

    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, ordenes: rows });
  } catch (error) {
    return next(error);
  }
}