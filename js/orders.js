// Order history: reads the orders from the server (students) or this browser (guests) and renders them newest first.
// CHANGE: Status now comes from the database, so counter staff updates show up here.
// Comments are in English; user-facing copy stays in Spanish.

import { formatearPrecio } from './cart.js';
import { obtenerOrdenes } from './api.js';

// CHANGE: Status values are the ones saved in the database; each one highlights a step of the progress list.
const ESTADOS = {
  // CHANGE: "modificador" is a presentation-only BEM suffix used by css/styles.css to color the status badge.
  'Pendiente': { etiqueta: 'Pendiente', paso: 0, modificador: 'pendiente' },
  'En preparación': { etiqueta: 'En preparación', paso: 1, modificador: 'preparacion' },
  'Listo': { etiqueta: 'Listo para recoger', paso: 2, modificador: 'listo' },
  'Entregado': { etiqueta: 'Entregado', paso: 2, modificador: 'entregado' },
  'Cancelado': { etiqueta: 'Cancelado', paso: -1, modificador: 'cancelado' }
};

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

// Kept for the transfer receipt label; steps are highlighted from the order status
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
  const infoEstado = ESTADOS[orden?.estado] || ESTADOS['Pendiente'];
  const estado = infoEstado.etiqueta;

  const tarjeta = crearElemento('article', 'orders__card');
  tarjeta.setAttribute('aria-label', `Estado del pedido ${orden?.folio || 'sin folio'}`);

  const info = crearElemento('div');
  info.append(
    crearElemento('h2', 'orders__folio', `Pedido ${orden?.folio || 'sin folio'}`),
    crearMeta(`${resumen} — Total: ${formatearPrecio(total)}`),
    crearMeta(`Recoge: ${orden?.nombre_recoge || 'Sin nombre'} · Pago: ${metodo}`),
    crearMeta(formatearFecha(orden?.fecha_hora))
  );

  if (orden?.tiene_comprobante) info.append(crearMeta('Comprobante de transferencia recibido'));

  const cabecera = crearElemento('div', 'orders__top');
  cabecera.append(info, crearElemento('span', `orders__status orders__status--active orders__status--${infoEstado.modificador}`, estado));

  const pasos = crearElemento('ol', 'orders__steps');
  pasos.append(
    crearPaso(`Pendiente / ${esTransferencia ? 'Comprobante recibido' : 'Pago en barra'}`, infoEstado.paso === 0),
    crearPaso('En preparación', infoEstado.paso === 1),
    crearPaso('Listo para recoger', infoEstado.paso === 2)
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

async function renderOrdenes() {
  const lista = document.getElementById('lista-pedidos');
  if (!lista) return;

  const vacio = document.getElementById('orders-empty');
  // CHANGE: obtenerOrdenes() is asynchronous now because it queries the server.
  const ordenes = ordenarPorFechaDescendente(await obtenerOrdenes());

  lista.replaceChildren(...ordenes.map(crearTarjeta));
  lista.hidden = ordenes.length === 0;
  if (vacio) vacio.hidden = ordenes.length > 0;
}

renderOrdenes();