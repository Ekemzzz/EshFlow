import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({
  path: process.env.ENV_FILE || '.env',
  quiet: true,
});

const databaseUrl = z
  .string()
  .min(1)
  .refine((value) => /^postgres(ql)?:\/\//.test(value), {
    message: 'Must be a PostgreSQL connection URL',
  });

const optionalSecret = z.string().optional().default('');

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5050),
    DATABASE_URL: databaseUrl,
    DIRECT_URL: databaseUrl,
    FRONTEND_URL: z.string().url(),
    BACKEND_URL: z.string().url(),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    JWT_ACCESS_EXPIRES_IN: z
      .string()
      .regex(/^\d+(ms|s|m|h|d)$/)
      .default('15m'),
    JWT_REFRESH_EXPIRES_IN: z
      .string()
      .regex(/^\d+(ms|s|m|h|d)$/)
      .default('30d'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    EMAIL_PROVIDER: z.enum(['disabled', 'resend']).default('disabled'),
    RESEND_API_KEY: optionalSecret,
    EMAIL_FROM: z.string().optional().default(''),
    CLOUDINARY_URL: optionalSecret,
    STORAGE_PROVIDER: z.enum(['local', 'cloudinary']).default('local'),
    UPLOAD_MAX_MB: z.coerce.number().int().min(1).max(50).default(10),
    UPLOAD_DIR: z.string().min(1).default('./uploads'),
  })
  .superRefine((config, context) => {
    if (
      ['staging', 'production'].includes(config.NODE_ENV) &&
      config.EMAIL_PROVIDER === 'disabled'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['EMAIL_PROVIDER'],
        message: 'Real email delivery is required in staging and production.',
      });
    }

    if (config.EMAIL_PROVIDER === 'resend') {
      if (!config.RESEND_API_KEY) {
        context.addIssue({
          code: 'custom',
          path: ['RESEND_API_KEY'],
          message: 'Required for Resend.',
        });
      }
      if (!config.EMAIL_FROM) {
        context.addIssue({ code: 'custom', path: ['EMAIL_FROM'], message: 'Required for Resend.' });
      }
    }

    if (config.STORAGE_PROVIDER === 'cloudinary' && !config.CLOUDINARY_URL) {
      context.addIssue({
        code: 'custom',
        path: ['CLOUDINARY_URL'],
        message: 'Required for Cloudinary storage.',
      });
    }
  });

const result = environmentSchema.safeParse(process.env);

if (!result.success) {
  console.error('Invalid backend environment configuration.', result.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = Object.freeze(result.data);
export const isProduction = env.NODE_ENV === 'production';
export const usesSecureCookies = ['staging', 'production'].includes(env.NODE_ENV);
