import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import 'dotenv/config';
import authRoutes from './routes/auth.routes.js';
import menuRoutes from './routes/menu.routes.js';
import { requireAuthPage } from './middleware/requireAuth.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

if (!process.env.SESSION_SECRET) {
  console.warn('SESSION_SECRET is not set; using an insecure development secret.');
}

const app = express();

app.use(express.json({ limit: '10kb' }));

// Server-side session; the browser only keeps a signed, httpOnly session id cookie
app.use(session({
  name: 'exquisiweb.sid',
  secret: process.env.SESSION_SECRET || 'exquisiweb-dev-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    maxAge: 2 * 60 * 60 * 1000
  }
}));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/menu', menuRoutes);

// Protected client catalog page (kept outside the public folders)
app.get('/catalogo', requireAuthPage, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(ROOT_DIR, 'views', 'catalogo.html'));
});

// Public assets: only the front-end folders and the top-level HTML pages are exposed,
// so src/, database/, docs/ and .env are never served
app.use('/css', express.static(path.join(ROOT_DIR, 'css')));
app.use('/img', express.static(path.join(ROOT_DIR, 'img')));
app.use('/js', express.static(path.join(ROOT_DIR, 'js')));
app.get(['/', '/:page'], (req, res, next) => {
  const page = req.params.page || 'index.html';
  if (!/^[a-z0-9-]+\.html$/i.test(page)) {
    return next();
  }
  return res.sendFile(path.join(ROOT_DIR, page), (err) => {
    if (err) {
      next();
    }
  });
});

// Unknown API route
app.use('/api', (req, res) => {
  res.status(404).json({ ok: false, message: 'Recurso no encontrado.' });
});

// Generic error handler: log details on the server, never leak them to the client
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) {
    return next(err);
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ ok: false, message: 'Solicitud con formato inválido.' });
  }
  return res.status(500).json({ ok: false, message: 'Ocurrió un error en el servidor. Intenta más tarde.' });
});

app.listen(PORT, () => {
  console.log(`Exquisiweb server running at http://localhost:${PORT}`);
});
