import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import 'dotenv/config';
import authRoutes from './routes/auth.routes.js';
import menuRoutes from './routes/menu.routes.js';
// CHANGE: Imported the order routes, the admin module routes and the admin page guard.
// WHY: Needed to expose order creation, the admin order API and the protected admin page.
import ordersRoutes from './routes/orders.routes.js';
import adminRoutes from './routes/admin.routes.js';
import { requireAuthPage } from './middleware/requireAuth.js';
import { requireAdminPage } from './middleware/requireAdmin.js';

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
// CHANGE: Mounted the order creation API (guests and students) and the admin-only API (requireAdmin inside admin.routes.js).
// WHY: Lets the app save orders and lets the cafeteria admin view and update them.
app.use('/api/orders', ordersRoutes);
app.use('/api/admin', adminRoutes);

// Protected client catalog page (kept outside the public folders)
app.get('/catalogo', requireAuthPage, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(ROOT_DIR, 'views', 'catalogo.html'));
});
// CHANGE: Served the admin page and its script only to logged-in cashier/administrator users.
// WHY: admin.html used to be public; now anyone else is redirected to the login page.
// Protected admin panel (kept outside the public folders, only rol 'admin')
app.get('/admin', requireAdminPage, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(ROOT_DIR, 'views', 'admin.html'));
});
app.get('/js/admin.js', requireAdminPage, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(ROOT_DIR, 'views', 'admin.js'));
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
    // CHANGE: Added handling for a missing receipt file and for receipts larger than 5 MB.
  // WHY: Gives the client a clear JSON message instead of a generic 500 error.
  if (err.status === 404) {
    return res.status(404).json({ ok: false, message: 'Archivo no encontrado.' });
  }
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ ok: false, message: 'El comprobante supera 5 MB.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ ok: false, message: 'Solicitud con formato inválido.' });
  }
  return res.status(500).json({ ok: false, message: 'Ocurrió un error en el servidor. Intenta más tarde.' });
});

app.listen(PORT, () => {
  console.log(`Exquisiweb server running at http://localhost:${PORT}`);
});
