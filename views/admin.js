// CHANGE: Admin panel script (served only to a logged-in admin at /js/admin.js).
// WHY: Shows the real orders from GET /api/admin/orders and updates their status with PATCH /api/admin/orders/:id/status.

// The five states of the orders table (same text as the ENUM in the database)
const ESTADOS = ['Pendiente', 'En preparación', 'Listo', 'Entregado', 'Cancelado'];
const PAYMENT_LABELS = { efectivo: 'Efectivo', transferencia: 'Transferencia' };

const body = document.getElementById('orders-body');
const message = document.getElementById('admin-message');
const filter = document.getElementById('filter-status');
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

// 401/403 means the session is gone or not an admin: go back to login
async function api(url, options) {
  const response = await fetch(url, { credentials: 'same-origin', ...options });
  if (response.status === 401 || response.status === 403) {
    window.location.assign('/login.html');
    throw new Error('unauthorized');
  }
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.message || 'Error inesperado.');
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

filter.addEventListener('change', () => loadOrders());
document.getElementById('refresh').addEventListener('click', () => loadOrders());
document.getElementById('logout').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  window.location.assign('/login.html');
});

loadOrders();