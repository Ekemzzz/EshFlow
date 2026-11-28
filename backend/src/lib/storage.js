import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';

// Cloudinary is the production object-storage provider; the local disk
// provider mirrors the EMAIL_PROVIDER=disabled pattern so development works
// without external accounts. Neon only ever stores metadata.
const allowedTypes = {
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/gif': ['.gif'],
  'image/webp': ['.webp'],
  'application/pdf': ['.pdf'],
  'text/plain': ['.txt'],
  'text/csv': ['.csv'],
  'application/json': ['.json'],
  'application/zip': ['.zip'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.ms-powerpoint': ['.ppt'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
};

export const maxUploadBytes = env.UPLOAD_MAX_MB * 1024 * 1024;

if (env.STORAGE_PROVIDER === 'cloudinary') {
  // CLOUDINARY_URL is picked up from the environment automatically.
  cloudinary.config({ secure: true });
}

export function validateUpload(file) {
  if (!file) {
    throw new AppError(400, 'FILE_REQUIRED', 'Choose a file to upload.');
  }
  if (file.size > maxUploadBytes) {
    throw new AppError(400, 'FILE_TOO_LARGE', `Files must be ${env.UPLOAD_MAX_MB} MB or smaller.`);
  }
  const fileName = path.basename(file.originalname).slice(0, 255);
  const extension = path.extname(fileName).toLowerCase();
  const extensions = allowedTypes[file.mimetype];
  if (!extensions || !extensions.includes(extension)) {
    throw new AppError(400, 'FILE_TYPE_NOT_ALLOWED', 'That file type is not allowed.');
  }
  return { fileName, extension };
}

export async function storeFile(buffer, fileName) {
  if (env.STORAGE_PROVIDER === 'cloudinary') {
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { resource_type: 'auto', folder: 'eshflow', public_id: randomUUID() },
        (error, uploaded) => (error ? reject(error) : resolve(uploaded)),
      );
      stream.end(buffer);
    });
    // The resource type is needed again for delivery and deletion.
    return { provider: 'cloudinary', storageKey: `${result.resource_type}/${result.public_id}` };
  }

  const storageKey = `${randomUUID()}${path.extname(fileName).toLowerCase()}`;
  await fs.mkdir(env.UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(env.UPLOAD_DIR, storageKey), buffer);
  return { provider: 'local', storageKey };
}

function splitCloudinaryKey(storageKey) {
  const separator = storageKey.indexOf('/');
  return {
    resourceType: storageKey.slice(0, separator),
    publicId: storageKey.slice(separator + 1),
  };
}

export function buildFileUrl(storageKey, disposition) {
  const { resourceType, publicId } = splitCloudinaryKey(storageKey);
  return cloudinary.url(publicId, {
    resource_type: resourceType,
    secure: true,
    sign_url: true,
    flags: disposition === 'attachment' ? 'attachment' : undefined,
  });
}

export async function readStoredFile(storageKey) {
  // Keys are server-generated, but basename keeps traversal impossible.
  return fs.readFile(path.join(env.UPLOAD_DIR, path.basename(storageKey)));
}

export async function deleteStoredFile(provider, storageKey) {
  if (provider === 'cloudinary') {
    const { resourceType, publicId } = splitCloudinaryKey(storageKey);
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
    return;
  }
  await fs.unlink(path.join(env.UPLOAD_DIR, path.basename(storageKey))).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
}
