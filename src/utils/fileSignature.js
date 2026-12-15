// Magic-byte checks for uploaded receipts; never trusts the declared MIME type alone
import { open } from 'node:fs/promises';

const SIGNATURES = {
  'image/jpeg': {
    length: 3,
    matches: (buf) => buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  },
  'image/png': {
    length: 8,
    matches: (buf) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
      .every((byte, index) => buf[index] === byte)
  },
  'image/webp': {
    length: 12,
    // "RIFF" at bytes 0..3 and "WEBP" at bytes 8..11
    matches: (buf) => buf.toString('ascii', 0, 4) === 'RIFF'
      && buf.toString('ascii', 8, 12) === 'WEBP'
  },
  'application/pdf': {
    length: 5,
    matches: (buf) => [0x25, 0x50, 0x44, 0x46, 0x2d]
      .every((byte, index) => buf[index] === byte)
  }
};

export async function validateReceiptSignature(filePath, expectedMimeType) {
  const signature = SIGNATURES[expectedMimeType];
  if (!filePath || !signature) {
    return false;
  }

  let handle;
  try {
    handle = await open(filePath, 'r');
    const header = Buffer.alloc(12);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (bytesRead < signature.length) {
      return false;
    }
    return signature.matches(header);
  } catch {
    return false;
  } finally {
    if (handle) {
      await handle.close().catch(() => {});
    }
  }
}
