// CHANGE: Admin panel script (served only to a logged-in admin at /js/admin.js).
// WHY: Shows the real orders from GET /api/admin/orders and updates their status with PATCH /api/admin/orders/:id/status.

// The five states of the orders table (same text as the ENUM in the database)
const ESTADOS = ['Pendiente', 'En preparación', 'Listo', 'Entregado', 'Cancelado'];
const PAYMENT_LABELS = { efectivo: 'Efectivo', transferencia: 'Transferencia' };
const DISH_TYPE_LABELS = { taco: 'Taco', burrito: 'Burrito', mollete: 'Mollete', extra: 'Extra' };
const DISH_TYPES = Object.keys(DISH_TYPE_LABELS);
const MIN_DISH_NAME_LENGTH = 3;
const MAX_DISH_NAME_LENGTH = 80;
const MAX_DISH_PRICE = 9999.99;
const MIN_PREP_TIME = 1;
const MAX_PREP_TIME = 120;

const body = document.getElementById('orders-body');
const message = document.getElementById('admin-message');
const filter = document.getElementById('filter-status');
const menuBody = document.getElementById('menu-admin-body');
const menuForm = document.getElementById('menu-form');
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showMessage(text, isError) {
  message.textContent = text;
  message.classList.toggle('admin__message--error', Boolean(isError));
  message.hidden = !text;
}

// Remove every client-side key related to the user session, cart, checkout and local orders
function clearClientSession() {
  try {
    sessionStorage.removeItem('exquisiweb.usuario');
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith('exquisiweb.checkout.'))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Ignore unavailable sessionStorage
  }

  try {
    localStorage.removeItem('exquisiweb.carrito');
    localStorage.removeItem('exquisiweb.ordenes');
  } catch {
    // Ignore unavailable localStorage
  }
}

// 401/403 means the session is gone or not an admin: clear storage and go back to login
async function api(url, options) {
  const response = await fetch(url, { credentials: 'same-origin', ...options });
  if (response.status === 401 || response.status === 403) {
    clearClientSession();
    window.location.assign('/login.html');
    throw new Error('unauthorized');
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('No se pudo interpretar la respuesta del servidor.');
  }
  if (!response.ok || !data?.ok) throw new Error(data?.message || 'Error inesperado.');
  return data;
}

function renderRow(orden) {
  const row = el('tr');
  row.dataset.id = orden.id_orden;
  // CHANGE: Presentation-only hook so css/styles.css can color the row status badge.
  row.dataset.estado = orden.estado;

  const folioCell = el('td');
  folioCell.append(el('strong', null, orden.folio));
  row.append(folioCell);

  const who = el('td');
  who.append(el('strong', null, orden.nombre_recoge));
  who.append(el('br'), el('small', null, orden.cliente ? `Cuenta: ${orden.cliente}` : 'Invitado'));
  row.append(who);

  const dishes = el('td');
  const list = el('ul', 'admin__items');
  for (const articulo of orden.articulos) {
    list.append(el('li', null, `${articulo.cantidad}x ${articulo.platillo}`));
  }
  dishes.append(list, el('small', null, `Total: ${money.format(orden.total)}`));
  row.append(dishes);

  const pay = el('td');
  pay.append(el('span', 'admin__badge', PAYMENT_LABELS[orden.metodo_pago] || '—'));
  if (orden.comprobante_ruta) {
    const link = el('a', 'admin__link', 'Ver comprobante');
    link.href = `/api/admin/orders/${orden.id_orden}/receipt`;
    link.target = '_blank';
    link.rel = 'noopener';
    pay.append(el('br'), link);
  }
  row.append(pay);

  const select = el('select', 'admin__select');
  select.setAttribute('aria-label', `Estado de la orden ${orden.folio}`);
  for (const estado of ESTADOS) {
    const option = el('option', null, estado);
    option.value = estado;
    option.selected = estado === orden.estado;
    select.append(option);
  }
  const stateCell = el('td');
  // CHANGE: Read-only status badge (saved state) shown above the select.
  stateCell.append(el('span', 'admin__status', orden.estado), select);
  row.append(stateCell);

  const button = el('button', 'button button--primary admin__btn-small', 'Guardar');
  button.type = 'button';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await api(`/api/admin/orders/${orden.id_orden}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado: select.value })
      });
      showMessage(`Orden ${orden.folio}: ${select.value}.`, false);
      await loadOrders(true);
    } catch (err) {
      if (err.message !== 'unauthorized') showMessage(err.message, true);
    } finally {
      button.disabled = false;
    }
  });
  const actionCell = el('td');
  actionCell.append(button);
  row.append(actionCell);
  return row;
}

async function loadOrders(keepMessage) {
  if (!keepMessage) showMessage('');
  try {
    const { ordenes } = await api('/api/admin/orders');
    // The status filter is applied here, on the list already received
    const visibles = filter.value ? ordenes.filter((orden) => orden.estado === filter.value) : ordenes;
    body.replaceChildren();
    if (!visibles.length) {
      const empty = el('tr');
      const cell = el('td', null, 'No hay pedidos para mostrar.');
      cell.colSpan = 6;
      empty.append(cell);
      body.append(empty);
      return;
    }
    body.append(...visibles.map(renderRow));
  } catch (err) {
    if (err.message !== 'unauthorized') showMessage(err.message, true);
  }
}

function renderMenuRow(platillo) {
  const row = el('tr');
  row.dataset.id = platillo.id_platillo;

  const nameCell = el('td');
  nameCell.append(el('strong', null, platillo.nombre));
  row.append(nameCell);

  row.append(el('td', null, DISH_TYPE_LABELS[platillo.tipo] || platillo.tipo));
  row.append(el('td', null, money.format(platillo.precio)));
  row.append(el('td', null, `${platillo.tiempo_preparacion} min`));

  const statusText = platillo.disponible ? 'Disponible' : 'Agotado';
  const statusCell = el('td');
  statusCell.append(el('span', 'admin__badge', statusText));
  row.append(statusCell);

  const toggleButton = el(
    'button',
    'button button--secondary admin__btn-small',
    platillo.disponible ? 'Marcar agotado' : 'Marcar disponible'
  );
  toggleButton.type = 'button';
  toggleButton.addEventListener('click', async () => {
    toggleButton.disabled = true;
    try {
      await api(`/api/admin/menu/${platillo.id_platillo}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disponible: !platillo.disponible })
      });
      showMessage(`${platillo.nombre}: ${platillo.disponible ? 'Agotado' : 'Disponible'}.`, false);
      await loadMenu(true);
    } catch (err) {
      if (err.message !== 'unauthorized') showMessage(err.message, true);
    } finally {
      toggleButton.disabled = false;
    }
  });

  const actionCell = el('td');
  actionCell.append(toggleButton);
  row.append(actionCell);
  return row;
}

async function loadMenu(keepMessage) {
  if (!keepMessage) showMessage('');
  try {
    const { platillos } = await api('/api/admin/menu');
    menuBody.replaceChildren();
    if (!platillos.length) {
      const empty = el('tr');
      const cell = el('td', null, 'No hay platillos registrados.');
      cell.colSpan = 6;
      empty.append(cell);
      menuBody.append(empty);
      return;
    }
    menuBody.append(...platillos.map(renderMenuRow));
  } catch (err) {
    if (err.message !== 'unauthorized') showMessage(err.message, true);
  }
}

menuForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const nombre = menuForm.elements.dish_name.value.trim();
  if (nombre.length < MIN_DISH_NAME_LENGTH || nombre.length > MAX_DISH_NAME_LENGTH) {
    showMessage(`El nombre del platillo debe tener entre ${MIN_DISH_NAME_LENGTH} y ${MAX_DISH_NAME_LENGTH} caracteres.`, true);
    menuForm.elements.dish_name.focus();
    return;
  }

  const tipo = menuForm.elements.dish_type.value;
  if (!DISH_TYPES.includes(tipo)) {
    showMessage('Elige una categoría válida: taco, burrito, mollete o extra.', true);
    menuForm.elements.dish_type.focus();
    return;
  }

  const precio = Number(menuForm.elements.dish_price.value);
  if (!Number.isFinite(precio) || precio <= 0 || precio > MAX_DISH_PRICE) {
    showMessage(`El precio debe ser un número mayor que 0 y menor o igual a ${MAX_DISH_PRICE}.`, true);
    menuForm.elements.dish_price.focus();
    return;
  }

  const tiempoPreparacion = Number(menuForm.elements.dish_prep_time.value);
  if (!Number.isInteger(tiempoPreparacion) || tiempoPreparacion < MIN_PREP_TIME || tiempoPreparacion > MAX_PREP_TIME) {
    showMessage(`El tiempo de preparación debe ser un entero entre ${MIN_PREP_TIME} y ${MAX_PREP_TIME} minutos.`, true);
    menuForm.elements.dish_prep_time.focus();
    return;
  }

  const estado = menuForm.elements.dish_status.value;
  if (estado !== 'disponible' && estado !== 'agotado') {
    showMessage('Elige una disponibilidad válida.', true);
    menuForm.elements.dish_status.focus();
    return;
  }

  const submitButton = menuForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const data = await api('/api/admin/menu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nombre,
        tipo,
        precio,
        tiempo_preparacion: tiempoPreparacion,
        disponible: estado === 'disponible'
      })
    });
    showMessage(data?.message || 'Platillo agregado al menú.', false);
    menuForm.reset();
    await loadMenu(true);
  } catch (err) {
    if (err.message !== 'unauthorized') showMessage(err.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

filter.addEventListener('change', () => loadOrders());
document.getElementById('refresh').addEventListener('click', () => {
  loadOrders();
  loadMenu();
});
document.getElementById('logout').addEventListener('click', async () => {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  } catch {
    // Offline: still clear local state and redirect
  } finally {
    clearClientSession();
    window.location.assign('/login.html');
  }
});

loadOrders();
loadMenu();