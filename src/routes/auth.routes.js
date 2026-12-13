import { Router } from 'express';
import bcrypt from 'bcryptjs';
import pool from '../config/db.js';
import { validateAuth } from '../middleware/validateAuth.js';
import * as authController from '../controllers/auth.controller.js';

const router = Router();

// Matches the column size of usuario.correo
const MAX_EMAIL_LENGTH = 120;
// bcrypt only uses the first 72 bytes; longer inputs are rejected to avoid wasted work
const MAX_PASSWORD_LENGTH = 72;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Same message for unknown email and wrong password so neither can be guessed
const INVALID_CREDENTIALS = 'Correo o contraseña incorrectos.';

// Hash compared when the email does not exist, so both failure paths take similar time
const DUMMY_HASH = bcrypt.hashSync('exquisiweb-dummy-password', 10);

// Check that both fields are present and well formed before touching the database
function validateCredentials(body) {
  const correo = typeof body?.correo === 'string' ? body.correo.trim().toLowerCase() : '';
  const contrasena = typeof body?.contrasena === 'string' ? body.contrasena : '';

  if (!correo || !contrasena) {
    return { error: 'Ingresa tu correo electrónico y tu contraseña.' };
  }
  if (correo.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(correo)) {
    return { error: 'Ingresa un correo electrónico con formato válido.' };
  }
  if (Buffer.byteLength(contrasena, 'utf8') > MAX_PASSWORD_LENGTH) {
    return { error: `La contraseña no puede superar ${MAX_PASSWORD_LENGTH} caracteres.` };
  }
  return { correo, contrasena };
}

// CHANGE: Login no longer filters by role, so admins can log in too (the redirect below depends on `rol`).
// WHY: Cafeteria staff need a session to reach the order panel.
// POST /api/auth/login - verify credentials (clients and staff) and open a session
router.post('/login', async (req, res, next) => {
  const credentials = validateCredentials(req.body);
  if (credentials.error) {
    return res.status(400).json({ ok: false, message: credentials.error });
  }

  try {
    // Parameterized query: user input never becomes part of the SQL text
    const [rows] = await pool.execute(
            `SELECT id_usuario, nombre, rol, contrasena
         FROM usuario
        WHERE correo = ? 
        LIMIT 1`,
      [credentials.correo]
    );
    const user = rows[0];

    // Always run a bcrypt comparison, even when no user matched
    const passwordMatches = await bcrypt.compare(credentials.contrasena, user ? user.contrasena : DUMMY_HASH);
    if (!user || !passwordMatches) {
      return res.status(401).json({ ok: false, message: INVALID_CREDENTIALS });
    }

    // New session id after login prevents session fixation
    req.session.regenerate((err) => {
      if (err) {
        return next(err);
      }
      req.session.user = {
        id_usuario: user.id_usuario,
        nombre: user.nombre,
               // CHANGE: The session keeps the role as `rol` ('cliente' or 'admin'); requireAdmin checks it.
        rol: user.rol
      };
      req.session.save((saveErr) => {
        if (saveErr) {
          return next(saveErr);
        }
        return res.json({
          ok: true,
          message: 'Acceso concedido.',
          user: { nombre: user.nombre },
                  // CHANGE: Admins go to /admin, clients go to /catalogo.
          redirect: user.rol === 'admin' ? '/admin' : '/catalogo'
        });
      });
    });
  } catch (err) {
    return next(err);
  }
});

// CHANGE: Added logout endpoint.
// WHY: Lets staff close their session from the admin panel.
// POST /api/auth/logout - destroy the session
router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) {
      return next(err);
    }
    res.clearCookie('exquisiweb.sid');
    return res.json({ ok: true });
  });
});

// CHANGE: Added validateAuth middleware to check email and password before hitting the controller.
router.post('/login', validateAuth, authController.login);
router.post('/logout', authController.logout);

export default router;
