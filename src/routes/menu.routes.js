import { Router } from 'express';
import pool from '../config/db.js';
import * as menuController from '../controllers/menu.controller.js';

const router = Router();

// GET /api/menu - public live catalog of available dishes (guest mode), read from the database on every request
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id_platillo, nombre, tipo, precio, tiempo_preparacion
         FROM platillo
        WHERE disponible = TRUE
        ORDER BY FIELD(tipo, 'taco', 'burrito', 'mollete', 'extra'), nombre`
    );

    // Prevent browsers and proxies from serving a stale catalog
    res.set('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      platillos: rows.map((row) => ({
        id_platillo: row.id_platillo,
        nombre: row.nombre,
        tipo: row.tipo,
        precio: Number(row.precio),
        tiempo_preparacion: row.tiempo_preparacion
      }))
    });
  } catch (err) {
    return next(err);
  }
});

// CHANGE: Added controller function to handle the menu listing logic.
router.get('/', menuController.listarMenu); 

export default router;
