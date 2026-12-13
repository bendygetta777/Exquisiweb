// Authentication controller: handles login verification and server session destruction
import bcrypt from 'bcryptjs';
import pool from '../config/db.js';

// Generic message so unknown emails and wrong passwords cannot be distinguished
const INVALID_CREDENTIALS = 'Correo o contraseña incorrectos.';
// Dummy hash ensures similar response timing when an email is not registered
const DUMMY_HASH = bcrypt.hashSync('exquisiweb-dummy-password', 10);

// POST /api/auth/login
export async function login(req, res, next) {
  try {
    const { correo, contrasena } = req.validatedAuth;

    const [rows] = await pool.execute(
      `SELECT id_usuario, nombre, rol, contrasena
         FROM usuario
        WHERE correo = ?
        LIMIT 1`,
      [correo]
    );
    const user = rows[0];

    const passwordMatches = await bcrypt.compare(contrasena, user ? user.contrasena : DUMMY_HASH);
    if (!user || !passwordMatches) {
      return res.status(401).json({ ok: false, message: INVALID_CREDENTIALS });
    }

    // Regenerate session ID on login to prevent session fixation
    return req.session.regenerate((err) => {
      if (err) {
        return next(err);
      }

      req.session.user = {
        id_usuario: user.id_usuario,
        nombre: user.nombre,
        rol: user.rol
      };

      return req.session.save((saveErr) => {
        if (saveErr) {
          return next(saveErr);
        }

        return res.json({
          ok: true,
          message: 'Acceso concedido.',
          user: { nombre: user.nombre },
          redirect: user.rol === 'admin' ? '/admin' : '/catalogo'
        });
      });
    });
  } catch (error) {
    return next(error);
  }
}

// POST /api/auth/logout
export function logout(req, res, next) {
  req.session.destroy((err) => {
    if (err) {
      return next(err);
    }
    res.clearCookie('exquisiweb.sid');
    return res.json({ ok: true });
  });
}