// Validation middleware for order creation requests; cleans up uploaded temp files on rejection
import fs from 'node:fs';
import { validateReceiptSignature } from '../utils/fileSignature.js';

const PAYMENT_METHODS = ['efectivo', 'transferencia'];
const MIN_NAME_LENGTH = 3;
const MAX_NAME_LENGTH = 80;
const NAME_PATTERN = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ'.\-\s]+$/;
const HAS_LETTER_PATTERN = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/;
const MAX_ITEMS = 30;
const MAX_QTY = 20;
const FOLIO_PATTERN = /^EXQ-[A-Z0-9]{4,14}$/;

async function removeTempReceipt(file) {
  if (file?.path) {
    await fs.promises.unlink(file.path).catch(() => {});
  }
}

export async function validateOrder(req, res, next) {
  const fail = async (message) => {
    await removeTempReceipt(req.file);
    return res.status(400).json({ ok: false, message });
  };

  const nombreRecoge = typeof req.body?.nombre_recoge === 'string' ? req.body.nombre_recoge.trim() : '';
  if (!nombreRecoge) {
    return fail('Indica el nombre de quien recogerá el pedido.');
  }
  if (nombreRecoge.length < MIN_NAME_LENGTH || nombreRecoge.length > MAX_NAME_LENGTH) {
    return fail(`El nombre de quien recoge debe tener entre ${MIN_NAME_LENGTH} y ${MAX_NAME_LENGTH} caracteres.`);
  }
  if (!NAME_PATTERN.test(nombreRecoge) || !HAS_LETTER_PATTERN.test(nombreRecoge)) {
    return fail('El nombre de quien recoge solo puede contener letras, espacios y signos básicos (\', ., -).');
  }

  const metodoPago = req.body?.metodo_pago;
  if (!PAYMENT_METHODS.includes(metodoPago)) {
    return fail('Elige un método de pago válido: efectivo o transferencia.');
  }

  let items = req.body?.items;
  if (typeof items === 'string') {
    try {
      items = JSON.parse(items);
    } catch {
      items = null;
    }
  }

  const validItems = Array.isArray(items)
    && items.length > 0
    && items.length <= MAX_ITEMS
    && items.every((item) => (
      Number.isInteger(item?.id_platillo)
      && item.id_platillo > 0
      && Number.isInteger(item?.cantidad)
      && item.cantidad >= 1
      && item.cantidad <= MAX_QTY
    ));

  if (!validItems) {
    return fail('El pedido debe incluir al menos un platillo con cantidad válida.');
  }

  if (req.invalidReceiptType) {
    return fail('El comprobante debe ser un archivo JPG, PNG, WEBP o PDF.');
  }

  if (metodoPago === 'transferencia' && !req.file) {
    return fail('Sube el comprobante de transferencia (JPG, PNG, WEBP o PDF de hasta 5 MB).');
  }

  // Verify the real file bytes match the declared image/PDF type
  if (metodoPago === 'transferencia' && req.file) {
    const validSignature = await validateReceiptSignature(req.file.path, req.file.mimetype);
    if (!validSignature) {
      return fail('El contenido del archivo no corresponde a una imagen JPG, PNG, WEBP o PDF válida.');
    }
  }

  // Cash orders do not use a transfer receipt; remove any file sent by mistake
  if (metodoPago === 'efectivo' && req.file) {
    await removeTempReceipt(req.file);
    req.file = undefined;
  }

  const folio = typeof req.body?.folio === 'string' && FOLIO_PATTERN.test(req.body.folio)
    ? req.body.folio
    : null;

  req.validatedOrder = {
    nombreRecoge,
    metodoPago,
    items,
    folio
  };

  return next();
}