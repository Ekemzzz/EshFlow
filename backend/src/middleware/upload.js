import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';
import { maxUploadBytes } from '../lib/storage.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes, files: 1 },
});

// Multer errors are translated into the same AppError shape as the rest of
// the API so clients see consistent validation failures.
export function uploadAttachment(request, response, next) {
  upload.single('file')(request, response, (error) => {
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === 'LIMIT_FILE_SIZE';
      return next(
        new AppError(
          400,
          tooLarge ? 'FILE_TOO_LARGE' : 'UPLOAD_INVALID',
          tooLarge
            ? `Files must be ${env.UPLOAD_MAX_MB} MB or smaller.`
            : 'The upload could not be processed.',
        ),
      );
    }
    return next(error);
  });
}
