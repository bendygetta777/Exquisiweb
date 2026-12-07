// Centralised API layer: every request shares the same credentials, error handling and response parsing.
// CHANGE: Orders are now saved in the database through POST /api/orders (the old localStorage-only storage is gone).
// localStorage only remembers the orders made in this browser so guests can follow their status.

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const ORDERS_STORAGE_KEY = 'exquisiweb.ordenes';
const PAYMENT_METHODS = new Set(['efectivo', 'transferencia']);

// Error carrying the HTTP status so callers can react to 401/400/500 when needed
export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Single entry point for fetch: cookies always travel with the request and failures become ApiError
async function apiFetch(path, { method = 'GET', body, headers, ...options } = {}) {
  let response;
  // CHANGE: FormData (receipt upload) is sent as-is; the browser sets the multipart header by itself.
  const esFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  try {
    response = await fetch(path, {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers: body === undefined || esFormData ? headers : { ...JSON_HEADERS, ...headers },
      body: body === undefined ? undefined : (esFormData ? body : JSON.stringify(body)),
      ...options
    });
  } catch {
    throw new ApiError('No fue posible conectar con el servidor. Intenta más tarde.');
  }

  const contentType = response.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok || (data && data.ok === false)) {
    const message = data?.message || 'No fue posible completar la solicitud. Intenta de nuevo.';
    throw new ApiError(message, response.status);
  }

  return data;
}

// GET /api/menu - public list of available dishes
export async function obtenerMenu() {
  const data = await apiFetch('/api/menu');
  const platillos = Array.isArray(data?.platillos) ? data.platillos : [];

  // Normalise the payload so the UI always receives numbers, even if MySQL returns strings
  return platillos.map((platillo) => ({
    id_platillo: Number(platillo.id_platillo),
    nombre: String(platillo.nombre ?? ''),
    tipo: String(platillo.tipo ?? ''),
    precio: Number(platillo.precio) || 0,
    tiempo_preparacion: Number(platillo.tiempo_preparacion) || 0
  }));
}

// POST /api/auth/login - opens the server session and returns the user plus the redirect target
export function iniciarSesion(correo, contrasena) {
  return apiFetch('/api/auth/login', {
    method: 'POST',
    body: { correo, contrasena }
  });
}

export function generarFolio(ordenesExistentes = []) {
  const usados = new Set(ordenesExistentes.map((orden) => orden?.folio));
  let folio = '';

  do {
    const marcaTiempo = Date.now().toString(36).toUpperCase().slice(-6);
    const aleatorio = Math.random().toString(36).toUpperCase().slice(2, 6);
    folio = `EXQ-${marcaTiempo}${aleatorio}`;
  } while (usados.has(folio));

  return folio;
}

function leerOrdenes() {
  try {
    const raw = localStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    // Corrupted or unavailable storage should not break the page
    return [];
  }
}

function guardarOrdenes(ordenes) {
  try {
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(ordenes));
  } catch {
    throw new ApiError('No fue posible guardar el pedido en este navegador. Revisa el espacio disponible.');
  }
}

function normalizarArticulos(articulos) {
  if (!Array.isArray(articulos) || articulos.length === 0) {
    throw new ApiError('Tu carrito está vacío; agrega platillos antes de confirmar el pedido.');
  }

  return articulos.map((articulo) => {
    const precio = Number(articulo.precio) || 0;
    const cantidad = Math.max(1, Math.trunc(Number(articulo.cantidad) || 1));

    return {
      id_platillo: Number(articulo.id_platillo),
      nombre: String(articulo.nombre ?? ''),
      precio,
      cantidad,
      subtotal: Number((precio * cantidad).toFixed(2))
    };
  });
}

// CHANGE: crearPedido() sends the order (with the receipt file) to POST /api/orders.
// WHY: The order must reach the database (tables ordenes and detalle_orden) so the admin can see it in /admin.
export async function crearPedido(datosPedido = {}) {
  const articulos = normalizarArticulos(datosPedido.articulos);
  const nombreRecoge = String(datosPedido.nombre_recoge ?? '').trim();
  const metodoPago = String(datosPedido.metodo_pago ?? '');

  if (!nombreRecoge) {
    throw new ApiError('Indica el nombre de quien recoge el pedido.');
  }
  if (!PAYMENT_METHODS.has(metodoPago)) {
    throw new ApiError('Selecciona un método de pago válido.');
  }

  const formData = new FormData();
  formData.append('nombre_recoge', nombreRecoge);
  formData.append('metodo_pago', metodoPago);
  if (datosPedido.folio) formData.append('folio', String(datosPedido.folio));
  formData.append('items', JSON.stringify(articulos.map((a) => ({ id_platillo: a.id_platillo, cantidad: a.cantidad }))));
  if (metodoPago === 'transferencia' && datosPedido.archivo) {
    formData.append('comprobante', datosPedido.archivo);
  }

  const data = await apiFetch('/api/orders', { method: 'POST', body: formData });
  const creado = data?.orden || {};

  // Remember the order in this browser (guests have no account to list their orders from)
  const pedido = {
    folio: String(creado.folio || datosPedido.folio || ''),
    fecha_hora: creado.fecha_hora || new Date().toISOString(),
    estado: creado.estado || 'Pendiente',
    articulos: articulos.map((a) => ({ nombre: a.nombre, cantidad: a.cantidad })),
    total: Number(creado.total) || articulos.reduce((suma, a) => suma + a.subtotal, 0),
    metodo_pago: metodoPago,
    nombre_recoge: nombreRecoge,
    tiene_comprobante: metodoPago === 'transferencia'
  };
  try {
    guardarOrdenes([pedido, ...leerOrdenes()].slice(0, 20));
  } catch {
    // The order already exists on the server; losing the local copy is not critical
  }
  return pedido;
}

// CHANGE: obtenerOrdenes() reads the real orders: GET /api/orders/mine for a logged-in student;
//         guests get the orders made in this browser, with their status refreshed from the server.
export async function obtenerOrdenes() {
  try {
    const data = await apiFetch('/api/orders/mine');
    return Array.isArray(data?.ordenes) ? data.ordenes : [];
  } catch {
    // No student session (401) or server unreachable: fall back to this browser's own orders
  }

  const locales = leerOrdenes().filter((orden) => orden.folio);
  if (locales.length === 0) return [];

  try {
    const folios = locales.map((orden) => orden.folio).join(',');
    const data = await apiFetch(`/api/orders/status?folios=${encodeURIComponent(folios)}`);
    const estados = new Map((data?.ordenes || []).map((o) => [o.folio, String(o.estado)]));
    locales.forEach((orden) => {
      if (estados.has(orden.folio)) orden.estado = estados.get(orden.folio);
    });
    guardarOrdenes(locales);
  } catch {
    // Keep the last known status
  }
  return locales;
}