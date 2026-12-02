import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../src/config/env.js';
import { buildFileUrl, deleteStoredFile, storeFile, validateUpload } from '../src/lib/storage.js';

// Storage-only smoke test: no database, no auth, no running server. It calls
// the same helpers the attachment service uses, so a pass proves the
// CLOUDINARY_URL credentials and the signed URL / delete round trip work.
// Usage: npm run test:storage-flow --workspace @eshflow/backend -- [file] [--keep]
const args = process.argv.slice(2);
const keep = args.includes('--keep');
const inputPath = args.find((arg) => arg !== '--keep');

assert.equal(
  env.STORAGE_PROVIDER,
  'cloudinary',
  'Set STORAGE_PROVIDER=cloudinary in backend/.env.',
);
assert.ok(env.CLOUDINARY_URL, 'Set CLOUDINARY_URL in backend/.env.');
assert.ok(
  !/[<>]/.test(env.CLOUDINARY_URL),
  'CLOUDINARY_URL still contains the <...> brackets from the dashboard snippet.',
);

const mimeTypes = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

let originalname = 'cloudinary-smoke.txt';
let buffer = Buffer.from(`Eshflow Cloudinary smoke test ${new Date().toISOString()}\n`);
if (inputPath) {
  const resolved = path.resolve(inputPath);
  const extension = path.extname(resolved).toLowerCase();
  assert.ok(
    mimeTypes[extension],
    `No known mimetype for ${extension || 'that file'}; use one of ${Object.keys(mimeTypes).join(', ')}.`,
  );
  originalname = path.basename(resolved);
  buffer = await fs.readFile(resolved);
}

const file = {
  originalname,
  mimetype: mimeTypes[path.extname(originalname).toLowerCase()],
  size: buffer.length,
};
const { fileName } = validateUpload(file);
console.log(`Uploading ${fileName} (${buffer.length} bytes) via ${env.STORAGE_PROVIDER}...`);

const stored = await storeFile(buffer, fileName);
assert.equal(stored.provider, 'cloudinary');
assert.match(stored.storageKey, /^[^/]+\/eshflow\//, 'Asset did not land in the eshflow folder.');
console.log(`Stored as ${stored.storageKey}`);

try {
  const inlineUrl = buildFileUrl(stored.storageKey, 'inline');
  const attachmentUrl = buildFileUrl(stored.storageKey, 'attachment');
  assert.match(
    inlineUrl,
    /^https:\/\/res\.cloudinary\.com\//,
    'Signed URL is not a Cloudinary host.',
  );
  assert.notEqual(attachmentUrl, inlineUrl, 'The attachment flag was not applied.');

  // The browser follows this same redirect with an Origin header, and the CDN
  // response headers decide whether fetch() may read the body at all.
  const response = await fetch(inlineUrl, { headers: { Origin: env.FRONTEND_URL } });
  assert.equal(response.status, 200, `Delivery failed with HTTP ${response.status}.`);
  const delivered = Buffer.from(await response.arrayBuffer());
  assert.equal(delivered.length, buffer.length, 'Downloaded bytes differ from what was uploaded.');
  console.log(`Downloaded ${delivered.length} bytes back and they match.`);
  console.log(`Signed URL: ${inlineUrl}`);
  console.log(
    `CORS: access-control-allow-origin=${response.headers.get('access-control-allow-origin') ?? '<absent>'}`,
  );
  console.log(
    `Disposition: ${response.headers.get('content-disposition') ?? '<absent>'}, ` +
      `content-type=${response.headers.get('content-type') ?? '<absent>'}`,
  );
} finally {
  if (keep) {
    console.log(
      'Keeping the asset (--keep). Delete it from the Cloudinary console or without the flag.',
    );
  } else {
    await deleteStoredFile(stored.provider, stored.storageKey);
    console.log('Deleted the asset, which confirms the credentials allow destroy as well.');
  }
}

console.log('Cloudinary storage flow verified.');
