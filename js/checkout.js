// Checkout flow: live cart summary, payment method, 5-minute transfer window,
// receipt validation and local order creation. Comments are in English; UI copy stays in Spanish.

import {
  CART_EVENT,
  CHECKOUT_STORAGE_KEYS,
  formatearPrecio,
  limpiarEstadoCheckout,
  obtenerCarrito,
  obtenerSubtotal,
  vaciarCarrito
} from './cart.js';
import { crearPedido, generarFolio } from './api.js';
import { obtenerUsuarioSesion } from './auth.js';

const TRANSFER_WINDOW_MS = 5 * 60 * 1000;
const MIN_NAME_LENGTH = 3;
const MAX_NAME_LENGTH = 80;
const NAME_PATTERN = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\-\s]+$/;
const HAS_LETTER_PATTERN = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/;
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'pdf']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

const dom = {};
let timerId = null;
let expiresAt = 0;
let expired = false;
let locked = false;
let folio = '';

function leerClave(clave) {
  try {
    return sessionStorage.getItem(clave);
  } catch {
    return null;
  }
}

function escribirClave(clave, valor) {
  try {
    if (valor === null) {
      sessionStorage.removeItem(clave);
    } else {
      sessionStorage.setItem(clave, valor);
    }
  } catch {
    // Storage can be unavailable; the flow still works for this page view
  }
}

function crearElemento(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function mostrarAlerta(texto) {
  if (!dom.alerta) return;
  dom.alerta.textContent = texto;
  dom.alerta.hidden = false;
}

function limpiarAlerta() {
  if (!dom.alerta) return;
  dom.alerta.textContent = '';
  dom.alerta.hidden = true;
}

function detenerTemporizador() {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
}

function ocultarPanelesTransferencia() {
  dom.comprobanteGroup.hidden = true;
  dom.datosBancarios.hidden = true;
  dom.timerPanel.hidden = true;
}

function actualizarBotonEnvio() {
  dom.submit.disabled = obtenerCarrito().length === 0;
}

function renderResumen() {
  const items = obtenerCarrito();

  dom.lista.replaceChildren(...items.map((item) => {
    const fila = crearElemento('li', 'checkout__item');
    fila.append(
      crearElemento('span', '', `${item.cantidad}x ${item.nombre}`),
      crearElemento('strong', '', formatearPrecio(item.precio * item.cantidad))
    );
    return fila;
  }));

  dom.total.textContent = formatearPrecio(obtenerSubtotal());
  dom.vacio.hidden = items.length > 0;

  if (items.length === 0) {
    // Empty cart: no countdown, no payment state and a disabled submit button
    detenerTemporizador();
    limpiarEstadoCheckout();
    limpiarAlerta();
    locked = false;
    expired = false;
    dom.cash.checked = false;
    dom.transfer.checked = false;
    dom.transfer.disabled = false;
    dom.cash.disabled = false;
    dom.avisoBloqueo.hidden = true;
    dom.avisoExpirado.hidden = true;
    dom.actions.hidden = false;
    dom.receipt.disabled = false;
    dom.receipt.value = '';
    ocultarPanelesTransferencia();
    dom.submit.disabled = true;
    return;
  }

  actualizarBotonEnvio();
}

function actualizarReloj() {
  const restante = expiresAt - Date.now();

  if (restante <= 0) {
    dom.temporizador.textContent = '00:00';
    mostrarExpirado();
    return;
  }

  // Round up so a fresh window shows 05:00 instead of 04:59
  const segundos = Math.ceil(restante / 1000);
  const minutosTexto = String(Math.floor(segundos / 60)).padStart(2, '0');
  const segundosTexto = String(segundos % 60).padStart(2, '0');
  dom.temporizador.textContent = `${minutosTexto}:${segundosTexto}`;
}

function iniciarTemporizador() {
  if (obtenerCarrito().length === 0 || locked) return;

  const guardado = Number(leerClave(CHECKOUT_STORAGE_KEYS.timer));
  if (Number.isFinite(guardado) && guardado > 0) {
    // Never extend an existing window, even after a reload
    expiresAt = guardado;
  } else {
    expiresAt = Date.now() + TRANSFER_WINDOW_MS;
    escribirClave(CHECKOUT_STORAGE_KEYS.timer, String(expiresAt));
  }

  dom.timerPanel.hidden = false;
  detenerTemporizador();
  actualizarReloj();

  if (!expired) {
    timerId = setInterval(actualizarReloj, 1000);
  }
}

function mostrarExpirado() {
  if (obtenerCarrito().length === 0) return;

  expired = true;
  detenerTemporizador();
  escribirClave(CHECKOUT_STORAGE_KEYS.method, 'transferencia');

  dom.temporizador.textContent = '00:00';
  dom.timerPanel.hidden = false;
  dom.avisoExpirado.hidden = false;
  dom.avisoBloqueo.hidden = true;
  dom.actions.hidden = true;

  // Block the upload and the payment choice: only the two recovery actions remain
  dom.receipt.value = '';
  dom.receipt.disabled = true;
  dom.cash.disabled = true;
  dom.transfer.disabled = true;
  dom.comprobanteGroup.hidden = true;
  dom.datosBancarios.hidden = true;
  limpiarAlerta();
}

function aplicarEfectivo() {
  if (locked) return;

  expired = false;
  detenerTemporizador();
  escribirClave(CHECKOUT_STORAGE_KEYS.method, 'efectivo');

  dom.cash.checked = true;
  dom.transfer.checked = false;
  dom.cash.disabled = false;
  dom.transfer.disabled = false;
  dom.avisoBloqueo.hidden = true;
  dom.avisoExpirado.hidden = true;
  dom.actions.hidden = false;
  dom.receipt.disabled = false;
  dom.receipt.value = '';
  ocultarPanelesTransferencia();
  limpiarAlerta();
  actualizarBotonEnvio();
}

function aplicarTransferencia() {
  if (locked) {
    dom.transfer.checked = false;
    dom.cash.checked = true;
    return;
  }

  expired = false;
  escribirClave(CHECKOUT_STORAGE_KEYS.method, 'transferencia');

  dom.cash.checked = false;
  dom.transfer.checked = true;
  dom.receipt.disabled = false;
  dom.comprobanteGroup.hidden = false;
  dom.datosBancarios.hidden = false;
  dom.avisoBloqueo.hidden = true;
  dom.avisoExpirado.hidden = true;
  dom.actions.hidden = false;
  limpiarAlerta();
  actualizarBotonEnvio();
  iniciarTemporizador();
}

// Restores the transfer lock after a cash fallback (e.g. F5): transfer stays disabled
function aplicarBloqueo() {
  locked = true;
  expired = false;
  detenerTemporizador();
  ocultarPanelesTransferencia();

  dom.receipt.value = '';
  dom.receipt.disabled = true;
  dom.transfer.checked = false;
  dom.transfer.disabled = true;
  dom.cash.checked = true;
  dom.cash.disabled = false;
  dom.avisoBloqueo.hidden = false;
  dom.avisoExpirado.hidden = true;
  dom.actions.hidden = false;
  limpiarAlerta();
  actualizarBotonEnvio();
}

function cambiarAEfectivo() {
  if (obtenerCarrito().length === 0) return;

  // Expired window: keep the cart, drop the deadline and lock transfers for this purchase
  escribirClave(CHECKOUT_STORAGE_KEYS.lock, '1');
  escribirClave(CHECKOUT_STORAGE_KEYS.timer, null);
  escribirClave(CHECKOUT_STORAGE_KEYS.method, 'efectivo');
  aplicarBloqueo();
}

function cancelarPedido() {
  detenerTemporizador();
  vaciarCarrito();
  limpiarEstadoCheckout();
  window.location.assign('/menu.html');
}

function validarComprobante(file) {
  const nombre = String(file?.name || '');
  const extension = nombre.includes('.') ? nombre.split('.').pop().toLowerCase() : '';

  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return 'El comprobante debe ser un archivo JPG, JPEG, PNG, WEBP o PDF.';
  }

  // Some Windows setups report an empty MIME type; the extension check above already vouched for it
  if (file.type && !ALLOWED_MIME_TYPES.has(file.type)) {
    return 'El contenido del archivo no corresponde a una imagen o PDF válido.';
  }

  return null;
}

function validarFormulario() {
  if (obtenerCarrito().length === 0) {
    return { mensaje: 'Tu carrito está vacío; agrega platillos antes de confirmar el pedido.' };
  }

  const nombre = dom.nombre.value.trim();
  if (!nombre) {
    return { mensaje: 'Indica el nombre de quien recogerá el pedido.', campo: dom.nombre };
  }
  // Same rules and messages as src/middleware/validateOrder.js
  if (nombre.length < MIN_NAME_LENGTH || nombre.length > MAX_NAME_LENGTH) {
    return { mensaje: `El nombre de quien recoge debe tener entre ${MIN_NAME_LENGTH} y ${MAX_NAME_LENGTH} caracteres.`, campo: dom.nombre };
  }
  if (!NAME_PATTERN.test(nombre) || !HAS_LETTER_PATTERN.test(nombre)) {
    return { mensaje: 'El nombre de quien recoge solo puede contener letras, espacios y signos básicos (\', ., -).', campo: dom.nombre };
  }

  const metodo = dom.form.elements.payment_method.value;
  if (metodo !== 'efectivo' && metodo !== 'transferencia') {
    return { mensaje: 'Selecciona un método de pago.' };
  }

  if (metodo === 'transferencia') {
    if (locked || expired) {
      return { mensaje: 'La transferencia ya no está disponible para este pedido; elige efectivo en barra.' };
    }

    const file = dom.receipt.files?.[0];
    if (!file) {
      return { mensaje: 'Sube tu comprobante de transferencia.', campo: dom.receipt };
    }

    const errorComprobante = validarComprobante(file);
    if (errorComprobante) {
      return { mensaje: errorComprobante, campo: dom.receipt };
    }
  }

  return null;
}

// CHANGE: confirmarPedido is async now; it sends the order and the receipt file to the server.
 async function confirmarPedido(event) {
  event.preventDefault();
  limpiarAlerta();

  const error = validarFormulario();
  if (error) {
    mostrarAlerta(error.mensaje);
    error.campo?.focus();
    return;
  }

  const metodo = dom.form.elements.payment_method.value;
  const file = metodo === 'transferencia' ? dom.receipt.files?.[0] : null;

  const textoBoton = dom.submit.textContent;
  dom.submit.disabled = true;
  dom.submit.textContent = 'Guardando...';

  try {
    await crearPedido({
      folio,
      articulos: obtenerCarrito(),
      nombre_recoge: dom.nombre.value.trim(),
      metodo_pago: metodo,
      archivo: file
    });

    detenerTemporizador();
    vaciarCarrito();
    limpiarEstadoCheckout();
    window.location.assign('/orders.html');
  } catch (err) {
    mostrarAlerta(err?.message || 'No fue posible guardar el pedido. Intenta de nuevo.');
    dom.submit.disabled = false;
    dom.submit.textContent = textoBoton;
  }
}

function prellenarNombre() {
  if (dom.nombre.value.trim()) return;

  const usuario = obtenerUsuarioSesion();
  if (usuario?.nombre) dom.nombre.value = usuario.nombre;
}

function guardarReferencia() {
    // CHANGE: The reference is generated without reading local orders; the server saves it with the order.
  folio = generarFolio();
  dom.referencia.textContent = folio;
}

function inicializar() {
  dom.form = document.getElementById('form-checkout');
  if (!dom.form) return; // Not the checkout page

  dom.lista = document.getElementById('checkout-items');
  dom.total = document.getElementById('checkout-total');
  dom.vacio = document.getElementById('checkout-vacio');
  dom.alerta = document.getElementById('checkout-alert');
  dom.nombre = document.getElementById('nombre-recoge');
  dom.cash = document.getElementById('pago-efectivo');
  dom.transfer = document.getElementById('pago-transferencia');
  dom.datosBancarios = document.getElementById('datos-bancarios');
  dom.referencia = document.getElementById('referencia-pedido');
  dom.timerPanel = document.getElementById('temporizador-panel');
  dom.temporizador = document.getElementById('temporizador');
  dom.avisoExpirado = document.getElementById('aviso-expirado');
  dom.avisoBloqueo = document.getElementById('aviso-bloqueo');
  dom.comprobanteGroup = document.getElementById('comprobante-group');
  dom.receipt = document.getElementById('receipt');
  dom.actions = document.getElementById('checkout-actions');
  dom.submit = dom.form.querySelector('.checkout__submit');
  dom.btnCambiar = document.getElementById('btn-cambiar-efectivo');
  dom.btnCancelar = document.getElementById('btn-cancelar-pedido');

  if (!dom.lista || !dom.submit) return;

  prellenarNombre();
  guardarReferencia();
  renderResumen();

  dom.form.addEventListener('submit', confirmarPedido);
  dom.cash.addEventListener('change', () => {
    if (dom.cash.checked) aplicarEfectivo();
  });
  dom.transfer.addEventListener('change', () => {
    if (dom.transfer.checked) aplicarTransferencia();
  });
  dom.btnCambiar.addEventListener('click', cambiarAEfectivo);
  dom.btnCancelar.addEventListener('click', cancelarPedido);
  document.addEventListener(CART_EVENT, renderResumen);

  if (obtenerCarrito().length === 0) return;

  // Restore the previous state of this tab: lock first, then the chosen method
  if (leerClave(CHECKOUT_STORAGE_KEYS.lock) === '1') {
    aplicarBloqueo();
    return;
  }

  const metodoGuardado = leerClave(CHECKOUT_STORAGE_KEYS.method);
  if (metodoGuardado === 'efectivo') {
    aplicarEfectivo();
  } else if (metodoGuardado === 'transferencia') {
    aplicarTransferencia();
  }
}

inicializar();
