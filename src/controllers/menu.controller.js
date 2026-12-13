// Menu controller: retrieves available dishes for the public catalog
import pool from '../config/db.js';

// GET /api/menu
export async function listarMenu(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT id_platillo, nombre, tipo, precio, tiempo_preparacion
         FROM platillo
        WHERE disponible = TRUE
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
        tiempo_preparacion: row.tiempo_preparacion
      }))
    });
  } catch (error) {
    return next(error);
  }
}