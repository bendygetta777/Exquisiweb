// Renders the live catalog from /api/menu and connects every dish to the persistent cart.
// Absorbs the previous js/catalogo.js logic: full catalog sections, inline menu lists and home highlights.

import { obtenerMenu } from './api.js';
import {
  CART_EVENT,
  agregarPlatillo,
  decrementarCantidad,
  eliminarPlatillo,
  formatearPrecio,
  incrementarCantidad,
  obtenerCantidad
} from './cart.js';

// Presentation data per dish type; the API only returns the type, so images and copy live here
const CATEGORIAS = [
  { tipo: 'taco', title: 'Tacos', description: 'Tortilla recién hecha con tus guisados favoritos.', image: '/img/tacos.jpg', alt: 'Plato de tacos' },
  { tipo: 'burrito', title: 'Burritos', description: 'Tortilla de harina bien rellena, ideal para llenarte.', image: '/img/burritos.jpg', alt: 'Burritos' },
  { tipo: 'mollete', title: 'Mollettes', description: 'Bolillo con frijoles, queso gratinado y tus ingredientes extra.', image: '/img/mollettes.jpg', alt: 'Mollettes con queso gratinado' },
  { tipo: 'extra', title: 'Extras', description: 'Complementa tu pedido con bebidas y acompañamientos.', image: '/img/combo-exquisi.jpg', alt: 'Platillo de enchiladas con pollo deshebrado' }
];

const platillosPorId = new Map();

function crearElemento(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function crearBotonAccion(texto, accion, id, etiqueta) {
  const boton = crearElemento('button', 'menu-intro__link', texto);
  boton.type = 'button';
  boton.dataset.menuAccion = accion;
  boton.dataset.id = String(id);
  if (etiqueta) boton.setAttribute('aria-label', etiqueta);
  return boton;
}

// Add button or quantity controls, rebuilt whenever the cart changes
function crearAcciones(platillo) {
  const acciones = crearElemento('div', 'menu-item__acciones');
  acciones.dataset.acciones = '';
  const cantidad = obtenerCantidad(platillo.id_platillo);

  if (cantidad === 0) {
    acciones.append(crearBotonAccion('Agregar', 'agregar', platillo.id_platillo, `Agregar ${platillo.nombre} al carrito`));
    return acciones;
  }

  const menos = crearBotonAccion('−', 'decrementar', platillo.id_platillo, `Quitar una unidad de ${platillo.nombre}`);
  const contador = crearElemento('span', 'menu-item__price', String(cantidad));
  contador.setAttribute('aria-label', `Cantidad en el carrito: ${cantidad}`);
  const mas = crearBotonAccion('+', 'incrementar', platillo.id_platillo, `Agregar una unidad de ${platillo.nombre}`);
  const quitar = crearBotonAccion('Quitar', 'eliminar', platillo.id_platillo, `Eliminar ${platillo.nombre} del carrito`);
  acciones.append(menos, contador, mas, quitar);
  return acciones;
}

function crearItemMenu(platillo) {
  const item = crearElemento('li', 'menu-item');
  item.dataset.platilloId = String(platillo.id_platillo);

  const info = crearElemento('div', 'menu-item__info');
  info.append(
    crearElemento('h3', 'menu-item__name', platillo.nombre),
    crearElemento('p', 'menu-item__description', `Tiempo de preparación: ${platillo.tiempo_preparacion} min`)
  );

  item.append(info, crearElemento('span', 'menu-item__price', formatearPrecio(platillo.precio)), crearAcciones(platillo));
  return item;
}

// Full section used by the /catalogo view
function crearSeccionCategoria(categoria, platillos) {
  const section = crearElemento('section', 'menu-category');
  section.id = `${categoria.tipo}s`;

  const inner = crearElemento('div', 'menu-category__container');
  const header = crearElemento('header', 'menu-category__header');
  header.append(
    crearElemento('h2', 'menu-category__title', categoria.title),
    crearElemento('p', 'menu-category__description', categoria.description)
  );

  const image = crearElemento('img', 'menu-category__image');
  image.src = categoria.image;
  image.alt = categoria.alt;
  image.loading = 'lazy';

  const list = crearElemento('ul', 'menu-list');
  platillos.forEach((platillo) => list.append(crearItemMenu(platillo)));

  inner.append(header, image, list);
  section.append(inner);
  return section;
}

// Home highlight card: keeps the standard card layout and the local image for that type
function crearTarjetaDestacada(categoria, platillo) {
  const article = crearElemento('article', 'product-card');
  article.dataset.platilloId = String(platillo.id_platillo);

  const image = crearElemento('img', 'product-card__image');
  image.src = categoria.image;
  image.alt = categoria.alt;
  image.loading = 'lazy';

  const body = crearElemento('div', 'product-card__body');
  const text = `${categoria.title} · ${formatearPrecio(platillo.precio)} · ${platillo.tiempo_preparacion} min`;
  const enlace = crearElemento('a', 'product-card__link button button--secondary', 'Ver opciones');
  enlace.href = `/menu.html#${categoria.tipo}s`;

  body.append(
    crearElemento('h3', 'product-card__title', platillo.nombre),
    crearElemento('p', 'product-card__text', text),
    crearAcciones(platillo),
    enlace
  );

  article.append(image, body);
  return article;
}

function renderCatalogo(platillos) {
  const contenedor = document.getElementById('catalogo');
  if (!contenedor) return;

  contenedor.replaceChildren();
  CATEGORIAS.forEach((categoria) => {
    const delTipo = platillos.filter((platillo) => platillo.tipo === categoria.tipo);
    if (delTipo.length > 0) contenedor.append(crearSeccionCategoria(categoria, delTipo));
  });
}

// Public menu page: fills the <ul> already present inside each category section
function renderListasExistentes(platillos) {
  document.querySelectorAll('[data-lista-tipo]').forEach((lista) => {
    const tipo = lista.dataset.listaTipo;
    const delTipo = platillos.filter((platillo) => platillo.tipo === tipo);

    lista.replaceChildren(...delTipo.map(crearItemMenu));

    const seccion = lista.closest('.menu-category');
    if (seccion) seccion.hidden = delTipo.length === 0;
  });
}

function renderDestacados(platillos) {
  const contenedor = document.getElementById('destacados');
  if (!contenedor) return;

  contenedor.replaceChildren();
  CATEGORIAS.forEach((categoria) => {
    const destacado = platillos.find((platillo) => platillo.tipo === categoria.tipo);
    if (destacado) contenedor.append(crearTarjetaDestacada(categoria, destacado));
  });
}

function mostrarEstado(texto) {
  document.querySelectorAll('[data-catalogo-status]').forEach((status) => {
    status.textContent = texto;
    status.hidden = !texto;
  });
}

// Refresh only the quantity controls, never the whole list, so scrolling is not lost
function actualizarAcciones() {
  document.querySelectorAll('[data-platillo-id]').forEach((item) => {
    const platillo = platillosPorId.get(Number(item.dataset.platilloId));
    const acciones = item.querySelector('[data-acciones]');
    if (platillo && acciones) acciones.replaceWith(crearAcciones(platillo));
  });
}

document.addEventListener('click', (event) => {
  const boton = event.target.closest('[data-menu-accion]');
  if (!boton) return;

  const id = Number(boton.dataset.id);
  const platillo = platillosPorId.get(id);
  if (!platillo) return;

  switch (boton.dataset.menuAccion) {
    case 'agregar':
      agregarPlatillo(platillo);
      break;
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

document.addEventListener(CART_EVENT, actualizarAcciones);

async function iniciarCatalogo() {
  const hayContenedores = document.getElementById('catalogo')
    || document.querySelector('[data-lista-tipo]')
    || document.getElementById('destacados');
  if (!hayContenedores) return;

  mostrarEstado('Cargando catálogo...');

  try {
    const platillos = await obtenerMenu();

    platillosPorId.clear();
    platillos.forEach((platillo) => platillosPorId.set(platillo.id_platillo, platillo));

    renderCatalogo(platillos);
    renderListasExistentes(platillos);
    renderDestacados(platillos);

    mostrarEstado(platillos.length === 0 ? 'Por el momento no hay platillos disponibles.' : '');
  } catch (err) {
    mostrarEstado(err.message || 'No fue posible cargar el catálogo. Intenta más tarde.');
  }
}

iniciarCatalogo();
