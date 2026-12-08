// CHANGE: New file. Guards for the admin module (cafeteria staff).
// WHY: Only a logged-in user with rol 'admin' may view or manage the order list.

// Guard for JSON API routes: 401 without a session, 403 for a logged-in client
export function requireAdmin(req, res, next) {
  const user = req.session?.user;
  if (!user) {
    return res.status(401).json({ ok: false, message: 'Debes iniciar sesión.' });
  }
  if (user.rol !== 'admin') {
    return res.status(403).json({ ok: false, message: 'No tienes permiso para realizar esta acción.' });
  }
  return next();
}

// Guard for the admin HTML page: send everyone else to the login page
export function requireAdminPage(req, res, next) {
  if (req.session?.user?.rol === 'admin') {
    return next();
  }
  return res.redirect('/login.html');
}