import { rateLimit } from 'express-rate-limit';

// Shared options: draft-7 standard headers without legacy X-RateLimit-* headers
const baseOptions = {
  standardHeaders: 'draft-7',
  legacyHeaders: false
};

// Limit failed login attempts per IP; successful logins do not count
export const loginLimiter = rateLimit({
  ...baseOptions,
  windowMs: 15 * 60 * 1000,
  limit: 12,
  skipSuccessfulRequests: true,
  handler: (req, res) => {
    res.status(429).json({
      ok: false,
      message: 'Demasiados intentos de inicio de sesión. Espera 15 minutos e inténtalo de nuevo.'
    });
  }
});

// Limit order submissions per IP before multer writes any receipt to disk
export const orderLimiter = rateLimit({
  ...baseOptions,
  windowMs: 10 * 60 * 1000,
  limit: 12,
  handler: (req, res) => {
    res.status(429).json({
      ok: false,
      message: 'Has realizado demasiados pedidos en poco tiempo. Espera unos minutos antes de volver a intentar.'
    });
  }
});

// Limit public order status lookups per IP
export const statusLimiter = rateLimit({
  ...baseOptions,
  windowMs: 60 * 1000,
  limit: 60,
  handler: (req, res) => {
    res.status(429).json({
      ok: false,
      message: 'Demasiadas consultas de estado. Intenta de nuevo en un momento.'
    });
  }
});
