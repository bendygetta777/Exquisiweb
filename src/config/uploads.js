// CHANGE: New file. Single place that defines where transfer receipts are stored.
// WHY: Both the order routes (save the file) and the admin controller (show the file) need the same folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Built with fileURLToPath so it also works on Windows
export const RECEIPTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../uploads/receipts');

// Git does not keep empty folders, so make sure it exists
fs.mkdirSync(RECEIPTS_DIR, { recursive: true });