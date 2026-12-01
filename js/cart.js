// Persistent shopping cart stored in localStorage and indexed by id_platillo.
// Every page that imports this module gets the navbar counter and, when present, the cart panel.
// The session navbar is imported here so all catalog pages share the same header state.

import './auth.js';

const CART_STORAGE_KEY = 'exquisiweb.carrito';
export const CART_EVENT = 'exquisiweb:carrito';

// Checkout timer and transfer lock live in sessionStorage; the cart owns their cleanup
// so an empty cart never leaves a stale countdown behind.
export const CHECKOUT_STORAGE_KEYS = Object.freeze({
  timer: 'exquisiweb.checkout.expiresAt',
  lock: 'exquisiweb.checkout.bloqueoTransferencia',
  method: 'exquisiweb.checkout.metodo'
});

export function limpiarEstadoCheckout() {
  try {
    Object.values(CHECKOUT_STORAGE_KEYS).forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Ignore unavailable storage
  }
}

const priceFormatter = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export function formatearPrecio(valor) {
  return priceFormatter.format(Number(valor) || 0);
}

function crearElemento(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// Storage keeps an object keyed by id_platillo so quantities are easy to update
function leerCarrito() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function guardarCarrito(items) {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota errors: the in-memory render still reflects the change
  }

  // Removing the last item (vaciar, decrementar or eliminar) also clears the checkout state
  if (Object.keys(items).length === 0) limpiarEstadoCheckout();

  actualizarVista();
  document.dispatchEvent(new CustomEvent(CART_EVENT, { detail: { items: obtenerCarrito() } }));
}

export function obtenerCarrito() {
  return Object.values(leerCarrito())
    .filter((item) => item && Number(item.id_platillo) && Number(item.cantidad) > 0)
    .map((item) => ({
      id_platillo: Number(item.id_platillo),
      nombre: String(item.nombre ?? ''),
      tipo: String(item.tipo ?? ''),
      precio: Number(item.precio) || 0,
      tiempo_preparacion: Number(item.tiempo_preparacion) || 0,
      cantidad: Math.max(1, Math.trunc(Number(item.cantidad) || 1))
    }));
}

export function obtenerCantidad(idPlatillo) {
  const item = leerCarrito()[String(idPlatillo)];
  return item ? Math.max(0, Math.trunc(Number(item.cantidad) || 0)) : 0;
}

export function obtenerCantidadTotal() {
  return obtenerCarrito().reduce((total, item) => total + item.cantidad, 0);
}

export function obtenerSubtotal() {
  return Number(obtenerCarrito().reduce((total, item) => total + item.precio * item.cantidad, 0).toFixed(2));
}

export function agregarPlatillo(platillo) {
  const id = Number(platillo?.id_platillo);
  if (!id) return;

  const items = leerCarrito();
  const actual = items[String(id)];

  items[String(id)] = {
    id_platillo: id,
    nombre: String(platillo.nombre ?? ''),
    tipo: String(platillo.tipo ?? ''),
    precio: Number(platillo.precio) || 0,
    tiempo_preparacion: Number(platillo.tiempo_preparacion) || 0,
    cantidad: actual ? Number(actual.cantidad) + 1 : 1
  };

  guardarCarrito(items);
}

export function incrementarCantidad(idPlatillo) {
  const id = String(idPlatillo);
  const items = leerCarrito();
  if (!items[id]) return;

  items[id].cantidad = Number(items[id].cantidad) + 1;
  guardarCarrito(items);
}

export function decrementarCantidad(idPlatillo) {
  const id = String(idPlatillo);
  const items = leerCarrito();
  if (!items[id]) return;

  const siguiente = Number(items[id].cantidad) - 1;
  if (siguiente <= 0) {
    delete items[id];
  } else {
    items[id].cantidad = siguiente;
  }

  guardarCarrito(items);
}

export function eliminarPlatillo(idPlatillo) {
  const items = leerCarrito();
  delete items[String(idPlatillo)];
  guardarCarrito(items);
}

export function vaciarCarrito() {
  guardarCarrito({});
}

function crearBotonAccion(texto, accion, id, etiqueta) {
  const boton = crearElemento('button', 'menu-intro__link', texto);
  boton.type = 'button';
  boton.dataset.carritoAccion = accion;
  boton.dataset.id = String(id);
  if (etiqueta) boton.setAttribute('aria-label', etiqueta);
  return boton;
}

function crearFilaCarrito(item) {
  const fila = crearElemento('li', 'menu-item');

  const info = crearElemento('div', 'menu-item__info');
  info.append(
    crearElemento('h3', 'menu-item__name', item.nombre),
    crearElemento(
      'p',
      'menu-item__description',
      `${formatearPrecio(item.precio)} c/u${item.tiempo_preparacion ? ` · ${item.tiempo_preparacion} min` : ''}`
    )
  );

  const acciones = crearElemento('div', 'menu-item__acciones');
  const menos = crearBotonAccion('−', 'decrementar', item.id_platillo, `Quitar una unidad de ${item.nombre}`);
  const cantidad = crearElemento('span', 'menu-item__price', String(item.cantidad));
  cantidad.setAttribute('aria-label', `Cantidad: ${item.cantidad}`);
  const mas = crearBotonAccion('+', 'incrementar', item.id_platillo, `Agregar una unidad de ${item.nombre}`);
  const quitar = crearBotonAccion('Quitar', 'eliminar', item.id_platillo, `Eliminar ${item.nombre} del carrito`);
  acciones.append(menos, cantidad, mas, quitar);

  fila.append(info, acciones, crearElemento('span', 'menu-item__price', formatearPrecio(item.precio * item.cantidad)));
  return fila;
}

function renderContadores() {
  const total = obtenerCantidadTotal();
  document.querySelectorAll('[data-carrito-contador]').forEach((contador) => {
    contador.textContent = String(total);
  });
}

function renderPanel() {
  const lista = document.getElementById('carrito-items');
  if (!lista) return;

  const items = obtenerCarrito();
  lista.replaceChildren(...items.map(crearFilaCarrito));

  const vacio = document.getElementById('carrito-vacio');
  if (vacio) vacio.hidden = items.length > 0;

  const subtotal = document.getElementById('carrito-subtotal');
  if (subtotal) subtotal.textContent = formatearPrecio(obtenerSubtotal());

  document.querySelectorAll('[data-carrito-vaciar]').forEach((boton) => {
    boton.disabled = items.length === 0;
  });

  const irCheckout = document.getElementById('carrito-checkout');
  if (irCheckout) irCheckout.setAttribute('aria-disabled', String(items.length === 0));
}

export function actualizarVista() {
  renderContadores();
  renderPanel();
}

function iniciarPanel() {
  const lista = document.getElementById('carrito-items');
  if (!lista) return;

  lista.addEventListener('click', (event) => {
    const boton = event.target.closest('[data-carrito-accion]');
    if (!boton) return;

    const id = Number(boton.dataset.id);
    switch (boton.dataset.carritoAccion) {
      case 'incrementar':
        incrementarCantidad(id);
        break;
      case 'decrementar':
        decrementarCantidad(id);
        break;
      case 'eliminar':
        eliminarPlatillo(id);
        break;
      default:
        break;
    }
  });

  document.querySelectorAll('[data-carrito-vaciar]').forEach((boton) => {
    boton.addEventListener('click', () => vaciarCarrito());
  });
}

// Another tab modified the cart: keep counters and panel in sync
window.addEventListener('storage', (event) => {
  if (event.key === CART_STORAGE_KEY) actualizarVista();
});

iniciarPanel();
actualizarVista();
