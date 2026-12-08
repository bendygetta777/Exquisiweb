// CHANGE: The session now stores `rol` (cliente or admin) instead of tipo_usuario.
// Allow the request only when an authenticated client session exists
function hasClientSession(req) {
  return Boolean(req.session && req.session.user && req.session.user.rol === 'cliente');
}

// Guard for JSON API routes: reject with 401 when there is no session
export function requireAuthApi(req, res, next) {
  if (hasClientSession(req)) {
    return next();
  }
  return res.status(401).json({ ok: false, message: 'Debes iniciar sesión para ver el catálogo.' });
}

// Guard for HTML pages: send the visitor to the login page when there is no session
export function requireAuthPage(req, res, next) {
  if (hasClientSession(req)) {
    return next();
  }
  return res.redirect('/login.html');
}