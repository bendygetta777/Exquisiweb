// Order history: reads the locally stored orders and renders them newest first.
// Comments are in English; user-facing copy stays in Spanish.

import { formatearPrecio } from './cart.js';
import { obtenerOrdenes } from './api.js';

const dateFormatter = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

function crearElemento(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function crearMeta(texto) {
  return crearElemento('p', 'orders__meta', texto);
}

function formatearFecha(valor) {
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? String(valor ?? '') : dateFormatter.format(fecha);
}

function formatearTamano(bytes) {
  const numero = Number(bytes) || 0;
  if (numero <= 0) return '';
  if (numero < 1024) return `${numero} B`;
  if (numero < 1024 * 1024) return `${(numero / 1024).toFixed(1)} KB`;
  return `${(numero / (1024 * 1024)).toFixed(1)} MB`;
}

function crearPaso(texto, activo) {
  return crearElemento('li', activo ? 'orders__step orders__step--current' : 'orders__step', texto);
}

function crearTarjeta(orden) {
  const articulos = Array.isArray(orden?.articulos) ? orden.articulos : [];
  const resumen = articulos
    .map((articulo) => `${Math.max(1, Number(articulo.cantidad) || 1)}x ${articulo.nombre || 'Platillo'}`)
    .join(', ') || 'Sin artículos';
  const total = Number(orden?.total ?? orden?.subtotal) || 0;
  const esTransferencia = orden?.metodo_pago === 'transferencia';
  const metodo = esTransferencia ? 'Transferencia bancaria' : 'Efectivo en barra';
  const estado = orden?.estado || 'Pendiente';

  const tarjeta = crearElemento('article', 'orders__card');
  tarjeta.setAttribute('aria-label', `Estado del pedido ${orden?.folio || 'sin folio'}`);

  const info = crearElemento('div');
  info.append(
    crearElemento('h2', 'orders__folio', `Pedido #${orden?.folio || 'sin folio'}`),
    crearMeta(`${resumen} — Total: ${formatearPrecio(total)}`),
    crearMeta(`Recoge: ${orden?.nombre_recoge || 'Sin nombre'} · Pago: ${metodo}`),
    crearMeta(formatearFecha(orden?.fecha_hora))
  );

  const comprobante = orden?.comprobante;
  if (comprobante?.nombre) {
    const tamano = formatearTamano(comprobante.tamano);
    info.append(crearMeta(`Comprobante: ${comprobante.nombre}${tamano ? ` (${tamano})` : ''}`));
  }

  const cabecera = crearElemento('div', 'orders__top');
  cabecera.append(info, crearElemento('span', 'orders__status orders__status--active', estado));

  const pasos = crearElemento('ol', 'orders__steps');
  pasos.append(
    crearPaso(`Pendiente / ${esTransferencia ? 'Comprobante recibido' : 'Pago en barra'}`, true),
    crearPaso('En preparación', false),
    crearPaso('Listo para recoger', false)
  );

  tarjeta.append(cabecera, pasos);
  return tarjeta;
}

function ordenarPorFechaDescendente(ordenes) {
  return ordenes.slice().sort((a, b) => {
    const fechaA = new Date(a?.fecha_hora).getTime() || 0;
    const fechaB = new Date(b?.fecha_hora).getTime() || 0;
    return fechaB - fechaA;
  });
}

function renderOrdenes() {
  const lista = document.getElementById('lista-pedidos');
  if (!lista) return;

  const vacio = document.getElementById('orders-empty');
  const ordenes = ordenarPorFechaDescendente(obtenerOrdenes());

  lista.replaceChildren(...ordenes.map(crearTarjeta));
  lista.hidden = ordenes.length === 0;
  if (vacio) vacio.hidden = ordenes.length > 0;
}

renderOrdenes();
