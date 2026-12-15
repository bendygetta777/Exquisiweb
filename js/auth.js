// Authentication module: client-side validation, session state in sessionStorage and the shared navbar.
// Visible messages stay in Spanish; code comments are in English.

import { iniciarSesion } from './api.js';

const SESSION_STORAGE_KEY = 'exquisiweb.usuario';
const CART_STORAGE_KEY = 'exquisiweb.carrito';
const ORDERS_STORAGE_KEY = 'exquisiweb.ordenes';
const CHECKOUT_STORAGE_PREFIX = 'exquisiweb.checkout.';
const LOGIN_PAGE = '/login.html';
const GUEST_PAGE = '/menu.html';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Limits mirrored from src/routes/auth.routes.js so the client fails fast
const MAX_EMAIL_LENGTH = 120;
const MAX_PASSWORD_BYTES = 72;

let loginSubmitText = null;

export function obtenerUsuarioSesion() {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const nombre = typeof parsed?.nombre === 'string' ? parsed.nombre.trim() : '';
    if (!nombre) return null;
    return {
      nombre,
      correo: typeof parsed.correo === 'string' ? parsed.correo : '',
      rol: typeof parsed.rol === 'string' ? parsed.rol : ''
    };
  } catch {
    return null;
  }
}

function guardarUsuarioSesion(usuario) {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
      nombre: usuario.nombre,
      correo: usuario.correo || '',
      rol: usuario.rol || ''
    }));
  } catch {
    // Private mode or full storage: the page still works, only the navbar state is lost
  }
}

function limpiarAlmacenamientoCliente() {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith(CHECKOUT_STORAGE_PREFIX))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Ignore unavailable sessionStorage
  }

  try {
    localStorage.removeItem(CART_STORAGE_KEY);
    localStorage.removeItem(ORDERS_STORAGE_KEY);
  } catch {
    // Ignore unavailable localStorage
  }
}

// Destroys the server session cookie and clears shared-browser storage

// CHANGE: Logout now also destroys the server session (POST /api/auth/logout), not only the browser state.
// WHY: The session cookie is httpOnly, so only the server can close it; otherwise staff stay logged in.
export async function cerrarSesion() {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  } catch {
    // Offline: the local state is still cleared below
  }
  limpiarAlmacenamientoCliente();
  renderNavSesion();
}

function crearEnlace(texto, href, extra = {}, className = 'main-nav__link') {
  const enlace = document.createElement('a');
  enlace.className = className;
  enlace.textContent = texto;
  enlace.href = href;
  Object.entries(extra).forEach(([clave, valor]) => enlace.setAttribute(clave, valor));
  return enlace;
}

// Replaces the #nav-sesion slot on every page with either the login link or the session state
export function renderNavSesion() {
  const usuario = obtenerUsuarioSesion();

  document.querySelectorAll('#nav-sesion').forEach((slot) => {
    slot.replaceChildren();

    if (!usuario) {
      const esPaginaLogin = window.location.pathname.endsWith('/login.html');
      const clase = esPaginaLogin ? 'main-nav__link main-nav__link--active' : 'main-nav__link';
      slot.append(crearEnlace('Login', LOGIN_PAGE, {}, clase));
      return;
    }

    const saludo = document.createElement('span');
    saludo.className = 'main-nav__link';
    saludo.textContent = `Hola, ${usuario.nombre}`;

    const cerrar = crearEnlace('Cerrar sesión', GUEST_PAGE, { 'data-nav-logout': '', title: 'Cerrar la sesión de este usuario' });
    slot.append(saludo, document.createTextNode(' · '));

    // Admins get a quick way back to the panel, except when already on /admin
    if (usuario.rol === 'admin' && window.location.pathname !== '/admin') {
      slot.append(crearEnlace('Panel', '/admin'), document.createTextNode(' · '));
    }

    slot.append(cerrar);
  });
}

function showMessage(message, text, isSuccess) {
  if (!message) return;
  message.textContent = text;
  message.classList.toggle('login__message--success', isSuccess);
  message.classList.toggle('login__message--error', !isSuccess);
  message.hidden = false;
}

function validarCredenciales(correo, contrasena) {
  if (!correo) {
    return { field: 'username', text: 'Ingresa tu correo electrónico.' };
  }
  if (correo.length > MAX_EMAIL_LENGTH) {
    return { field: 'username', text: `El correo no puede superar ${MAX_EMAIL_LENGTH} caracteres.` };
  }
  if (!EMAIL_PATTERN.test(correo)) {
    return { field: 'username', text: 'Ingresa un correo electrónico con formato válido (ej. nombre@dominio.com).' };
  }
  if (!contrasena) {
    return { field: 'password', text: 'Ingresa tu contraseña.' };
  }
  if (new TextEncoder().encode(contrasena).length > MAX_PASSWORD_BYTES) {
    return { field: 'password', text: `La contraseña no puede superar ${MAX_PASSWORD_BYTES} caracteres.` };
  }
  return null;
}

function iniciarFormularioLogin() {
  const form = document.querySelector('.login__form');
  if (!form) return;

  const message = document.querySelector('.login__message');
  const submitButton = form.querySelector('.login__button');
  const emailInput = form.elements.username;
  const passwordInput = form.elements.password;

  if (!submitButton || !emailInput || !passwordInput) return;

  loginSubmitText = submitButton.textContent;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const correo = emailInput.value.trim().toLowerCase();
    const contrasena = passwordInput.value;
    const error = validarCredenciales(correo, contrasena);

    if (error) {
      showMessage(message, error.text, false);
      form.elements[error.field]?.focus();
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = 'Entrando...';

    try {
      const data = await iniciarSesion(correo, contrasena);
      const nombre = typeof data?.user?.nombre === 'string' && data.user.nombre.trim()
        ? data.user.nombre.trim()
        : correo;

      const rol = typeof data?.user?.rol === 'string' ? data.user.rol : '';
      guardarUsuarioSesion({ nombre, correo, rol });
      renderNavSesion();
      showMessage(message, data?.message || 'Acceso concedido.', true);

      // Only follow server-provided paths inside this site
      const redirect = typeof data?.redirect === 'string' && data.redirect.startsWith('/') && !data.redirect.startsWith('//')
        ? data.redirect
        : '/catalogo';
      window.location.assign(redirect);
    } catch (err) {
      showMessage(message, err?.message || 'No fue posible iniciar sesión. Intenta más tarde.', false);
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = loginSubmitText || 'Entrar';
    }
  });
}

document.addEventListener('click', async (event) => {
  if (!event.target.closest('[data-nav-logout]')) return;

  event.preventDefault();
  await cerrarSesion();
  window.location.assign(GUEST_PAGE);
});

// Sync the local session copy with the real server session on every page load
async function sincronizarSesionServidor() {
  try {
    const response = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    const serverUser = data?.user;
    const localUser = obtenerUsuarioSesion();

    if (!serverUser) {
      if (localUser) {
        try {
          sessionStorage.removeItem(SESSION_STORAGE_KEY);
        } catch {
          // Ignore unavailable storage
        }
        renderNavSesion();
      }
      return;
    }

    const nombre = typeof serverUser.nombre === 'string' ? serverUser.nombre.trim() : '';
    const rol = typeof serverUser.rol === 'string' ? serverUser.rol : '';
    if (!nombre) return;

    const changed = !localUser || localUser.nombre !== nombre || localUser.rol !== rol;
    if (changed) {
      guardarUsuarioSesion({ nombre, correo: localUser?.correo || '', rol });
      renderNavSesion();
    }
  } catch {
    // Offline or invalid response: keep the local state
  }
}

renderNavSesion();
iniciarFormularioLogin();
sincronizarSesionServidor();
