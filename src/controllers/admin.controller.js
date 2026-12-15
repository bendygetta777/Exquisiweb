// CHANGE: New file. Controller of the admin module: list orders and update their status.
// WHY: Keeps SQL and validation out of the routes (MVC). Every error is passed on with `return next(error)`.
import path from 'node:path';
import pool from '../config/db.js';
import { RECEIPTS_DIR } from '../config/uploads.js';

// Same five values as the ENUM of ordenes.estado
const ESTADOS_VALIDOS = ['Pendiente', 'En preparación', 'Listo', 'Entregado', 'Cancelado'];
// Same four values as the ENUM of platillo.tipo
const TIPOS_PLATILLO = ['taco', 'burrito', 'mollete', 'extra'];
const MIN_DISH_NAME_LENGTH = 3;
const MAX_DISH_NAME_LENGTH = 80;
const MAX_DISH_PRICE = 9999.99;
const MIN_PREP_TIME = 1;
const MAX_PREP_TIME = 120;

function isValidPrice(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= MAX_DISH_PRICE;
}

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

// GET /api/admin/menu - full menu including unavailable dishes, grouped by type
// and sorted by name inside each type
export async function listarMenuAdmin(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT id_platillo, nombre, tipo, precio, tiempo_preparacion, disponible
         FROM platillo
        ORDER BY FIELD(tipo, 'taco', 'burrito', 'mollete', 'extra'), nombre`
    );

    res.set('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      platillos: rows.map((row) => ({
        id_platillo: row.id_platillo,
        nombre: row.nombre,
        tipo: row.tipo,
        precio: Number(row.precio),
        tiempo_preparacion: row.tiempo_preparacion,
        disponible: Boolean(row.disponible)
      }))
    });
  } catch (error) {
    return next(error);
  }
}

// POST /api/admin/menu - add a new dish to the catalog
export async function crearPlatillo(req, res, next) {
  try {
    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
    if (nombre.length < MIN_DISH_NAME_LENGTH || nombre.length > MAX_DISH_NAME_LENGTH) {
      return res.status(400).json({
        ok: false,
        message: `El nombre del platillo debe tener entre ${MIN_DISH_NAME_LENGTH} y ${MAX_DISH_NAME_LENGTH} caracteres.`
      });
    }

    const tipo = req.body?.tipo;
    if (typeof tipo !== 'string' || !TIPOS_PLATILLO.includes(tipo)) {
      return res.status(400).json({
        ok: false,
        message: 'Elige una categoría válida: taco, burrito, mollete o extra.'
      });
    }

    const precio = req.body?.precio;
    if (!isValidPrice(precio)) {
      return res.status(400).json({
        ok: false,
        message: `El precio debe ser un número mayor que 0 y menor o igual a ${MAX_DISH_PRICE}.`
      });
    }

    const tiempoPreparacion = req.body?.tiempo_preparacion;
    if (!Number.isInteger(tiempoPreparacion) || tiempoPreparacion < MIN_PREP_TIME || tiempoPreparacion > MAX_PREP_TIME) {
      return res.status(400).json({
        ok: false,
        message: `El tiempo de preparación debe ser un entero entre ${MIN_PREP_TIME} y ${MAX_PREP_TIME} minutos.`
      });
    }

    const disponible = req.body?.disponible === undefined ? true : req.body.disponible;
    if (typeof disponible !== 'boolean') {
      return res.status(400).json({ ok: false, message: 'La disponibilidad debe ser verdadera o falsa.' });
    }

    const [result] = await pool.execute(
      'INSERT INTO platillo (nombre, tipo, precio, tiempo_preparacion, disponible) VALUES (?, ?, ?, ?, ?)',
      [nombre, tipo, precio, tiempoPreparacion, disponible]
    );

    return res.status(201).json({
      ok: true,
      message: 'Platillo agregado al menú.',
      platillo: {
        id_platillo: result.insertId,
        nombre,
        tipo,
        precio,
        tiempo_preparacion: tiempoPreparacion,
        disponible
      }
    });
  } catch (error) {
    return next(error);
  }
}

// PATCH /api/admin/menu/:id - update price and/or availability of a dish
export async function actualizarPlatillo(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ ok: false, message: 'El id del platillo debe ser un entero positivo.' });
    }

    const updates = [];
    const params = [];

    if (req.body && Object.hasOwn(req.body, 'precio')) {
      if (!isValidPrice(req.body.precio)) {
        return res.status(400).json({
          ok: false,
          message: `El precio debe ser un número mayor que 0 y menor o igual a ${MAX_DISH_PRICE}.`
        });
      }
      updates.push('precio = ?');
      params.push(req.body.precio);
    }

    if (req.body && Object.hasOwn(req.body, 'disponible')) {
      if (typeof req.body.disponible !== 'boolean') {
        return res.status(400).json({ ok: false, message: 'La disponibilidad debe ser verdadera o falsa.' });
      }
      updates.push('disponible = ?');
      params.push(req.body.disponible ? 1 : 0);
    }

    if (updates.length === 0) {
      return res.status(400).json({
        ok: false,
        message: 'Envía un precio o una disponibilidad válidos para actualizar el platillo.'
      });
    }

    params.push(id);
    const [result] = await pool.execute(
      `UPDATE platillo SET ${updates.join(', ')} WHERE id_platillo = ?`,
      params
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ ok: false, message: 'Platillo no encontrado.' });
    }
    return res.json({ ok: true, message: 'Platillo actualizado.' });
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

    // Private, inline receipt response with a strict CSP that still allows the native PDF viewer
    const safeName = path.basename(rows[0].comprobante_ruta);
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Content-Security-Policy', "default-src 'self'; object-src 'self'; frame-ancestors 'none'");
    res.set('Content-Disposition', `inline; filename="${safeName}"`);
    // basename guards against any folder path stored in the column
    const file = path.join(RECEIPTS_DIR, safeName);
    return res.sendFile(file, (err) => {
      if (err) next(err.code === 'ENOENT' ? Object.assign(new Error('missing'), { status: 404 }) : err);
    });
  } catch (error) {
    return next(error);
  }
}