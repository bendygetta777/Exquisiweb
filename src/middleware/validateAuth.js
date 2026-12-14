// Validation middleware for authentication requests before reaching auth.controller.js

const MAX_EMAIL_LENGTH = 120;
// bcrypt truncates passwords beyond 72 UTF-8 bytes
const MAX_PASSWORD_BYTES = 72;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateAuth(req, res, next) {
  const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
  const contrasena = typeof req.body?.contrasena === 'string' ? req.body.contrasena : '';

  if (!correo || !contrasena) {
    return res.status(400).json({ ok: false, message: 'Ingresa tu correo electrónico y tu contraseña.' });
  }
  if (correo.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(correo)) {
    return res.status(400).json({ ok: false, message: 'Ingresa un correo electrónico con formato válido.' });
  }
  if (Buffer.byteLength(contrasena, 'utf8') > MAX_PASSWORD_BYTES) {
    return res.status(400).json({
      ok: false,
      message: `La contraseña no puede superar ${MAX_PASSWORD_BYTES} caracteres.`
    });
  }

  req.validatedAuth = { correo, contrasena };
  return next();
}