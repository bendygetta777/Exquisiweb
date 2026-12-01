// Centralised API layer: every request shares the same credentials, error handling and response parsing.
// Order endpoints do not exist yet in the backend, so orders are persisted in localStorage for now.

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

  try {
    response = await fetch(path, {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers: body === undefined ? headers : { ...JSON_HEADERS, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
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

// Only receipt metadata is stored: the file itself never reaches localStorage
function normalizarComprobante(comprobante) {
  if (!comprobante) return null;

  return {
    nombre: String(comprobante.nombre ?? '').slice(0, 120),
    tipo: String(comprobante.tipo ?? '').slice(0, 80),
    tamano: Number(comprobante.tamano) || 0
  };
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

// crearPedido() is ready to be swapped for POST /api/orders once the backend exposes it:
// return apiFetch('/api/orders', { method: 'POST', body: datosPedido });
export function crearPedido(datosPedido = {}) {
  const articulos = normalizarArticulos(datosPedido.articulos);
  const nombreRecoge = String(datosPedido.nombre_recoge ?? '').trim();
  const metodoPago = String(datosPedido.metodo_pago ?? '');

  if (!nombreRecoge) {
    throw new ApiError('Indica el nombre de quien recoge el pedido.');
  }
  if (!PAYMENT_METHODS.has(metodoPago)) {
    throw new ApiError('Selecciona un método de pago válido.');
  }

  const ordenes = leerOrdenes();
  const subtotal = Number(articulos.reduce((suma, articulo) => suma + articulo.subtotal, 0).toFixed(2));
  const pedido = {
    folio: datosPedido.folio && !ordenes.some((orden) => orden.folio === datosPedido.folio)
      ? String(datosPedido.folio)
      : generarFolio(ordenes),
    fecha_hora: new Date().toISOString(),
    canal: 'web',
    estado: 'Pendiente',
    articulos,
    subtotal,
    total: subtotal,
    metodo_pago: metodoPago,
    nombre_recoge: nombreRecoge,
    comprobante: normalizarComprobante(datosPedido.comprobante),
    origen: 'local'
  };

  ordenes.push(pedido);
  guardarOrdenes(ordenes);

  return pedido;
}

// obtenerOrdenes() will call GET /api/orders when it exists; for now it reads the local copy
export function obtenerOrdenes() {
  return leerOrdenes()
    .slice()
    .sort((a, b) => String(b.fecha_hora).localeCompare(String(a.fecha_hora)));
}
