// Render the live catalog returned by /api/menu using the existing menu components

// Presentation data per dish type (the database stores only the type)
const CATEGORIES = [
  { tipo: 'taco', title: 'Tacos', description: 'Tortilla recién hecha con tus guisados favoritos.', image: 'img/tacos.jpg', alt: 'Plato de tacos' },
  { tipo: 'burrito', title: 'Burritos', description: 'Tortilla de harina bien rellena, ideal para llenarte.', image: 'img/burritos.jpg', alt: 'Burritos' },
  { tipo: 'mollete', title: 'Mollettes', description: 'Bolillo con frijoles, queso gratinado y tus ingredientes extra.', image: 'img/mollettes.jpg', alt: 'Mollettes con queso gratinado' },
  { tipo: 'extra', title: 'Extras', description: 'Complementa tu pedido con bebidas y acompañamientos.', image: 'img/combo-exquisi.jpg', alt: 'Platillo de enchiladas con pollo deshebrado' }
];

const container = document.getElementById('catalogo');
const status = document.querySelector('.catalog-status');
const priceFormatter = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

function setStatus(text) {
  status.textContent = text;
  status.hidden = !text;
}

// Build DOM nodes with textContent so database values are never parsed as HTML
function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderItem(platillo) {
  const item = createElement('li', 'menu-item');
  const info = createElement('div', 'menu-item__info');
  info.append(
    createElement('h3', 'menu-item__name', platillo.nombre),
    createElement('p', 'menu-item__description', `Tiempo de preparación: ${platillo.tiempo_preparacion} min`)
  );
  item.append(info, createElement('span', 'menu-item__price', priceFormatter.format(platillo.precio)));
  return item;
}

function renderCategory(category, platillos) {
  const section = createElement('section', 'menu-category');
  section.id = `${category.tipo}s`;
  const inner = createElement('div', 'menu-category__container');

  const header = createElement('header', 'menu-category__header');
  header.append(
    createElement('h2', 'menu-category__title', category.title),
    createElement('p', 'menu-category__description', category.description)
  );

  const image = createElement('img', 'menu-category__image');
  image.src = category.image;
  image.alt = category.alt;
  image.loading = 'lazy';

  const list = createElement('ul', 'menu-list');
  platillos.forEach((platillo) => list.append(renderItem(platillo)));

  inner.append(header, image, list);
  section.append(inner);
  return section;
}

async function loadCatalog() {
  setStatus('Cargando catálogo...');
  try {
    const response = await fetch('/api/menu', { credentials: 'same-origin', cache: 'no-store' });

    // Session expired or missing: go back to login
    if (response.status === 401) {
      window.location.assign('/login.html');
      return;
    }

    const data = await response.json();
    if (!response.ok || !data.ok) {
      setStatus(data.message || 'No fue posible cargar el catálogo.');
      return;
    }

    container.replaceChildren();
    CATEGORIES.forEach((category) => {
      const platillos = data.platillos.filter((platillo) => platillo.tipo === category.tipo);
      if (platillos.length > 0) {
        container.append(renderCategory(category, platillos));
      }
    });

    setStatus(data.platillos.length === 0 ? 'Por el momento no hay platillos disponibles.' : '');
  } catch (err) {
    setStatus('No fue posible conectar con el servidor. Intenta más tarde.');
  }
}

loadCatalog();
