// CHANGE: The session stores `rol` (cliente or admin); both roles count as authenticated.
// Allow the request only when an authenticated client or admin session exists
function hasAuthenticatedSession(req) {
  const rol = req.session?.user?.rol;
  return Boolean(req.session && req.session.user && (rol === 'cliente' || rol === 'admin'));
}

// Guard for JSON API routes: reject with 401 when there is no session
export function requireAuthApi(req, res, next) {
  if (hasAuthenticatedSession(req)) {
    return next();
  }
  return res.status(401).json({ ok: false, message: 'Debes iniciar sesión para continuar.' });
}

// Guard for HTML pages: send the visitor to the login page when there is no session
export function requireAuthPage(req, res, next) {
  if (hasAuthenticatedSession(req)) {
    return next();
  }
  return res.redirect('/login.html');
}