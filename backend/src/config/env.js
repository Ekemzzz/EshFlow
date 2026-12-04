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
    EMAIL_PROVIDER: z.enum(['disabled', 'resend', 'smtp']).default('disabled'),
    RESEND_API_KEY: optionalSecret,
    EMAIL_FROM: z.string().optional().default(''),
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().default(''),
    SMTP_PASS: z.string().default(''),
    MAIL_FROM: z.string().default(''),
    CLOUDINARY_URL: optionalSecret,
    STORAGE_PROVIDER: z.enum(['local', 'cloudinary']).default('local'),
    UPLOAD_MAX_MB: z.coerce.number().int().min(1).max(50).default(10),
    UPLOAD_DIR: z.string().min(1).default('./uploads'),
    AI_PROVIDER: z.enum(['disabled', 'google', 'openai']).default('disabled'),
    AI_API_KEY: optionalSecret,
    AI_MODEL: z.string().optional().default(''),
    AI_MAX_CONTEXT_TASKS: z.coerce.number().int().min(10).max(500).default(200),
    AI_MAX_REQUESTS_PER_DAY: z.coerce.number().int().min(1).max(1000).default(100),
    // Proposals, not questions: how many cards one person may be offered a day.
    AI_MAX_ACTIONS_PER_DAY: z.coerce.number().int().min(1).max(1000).default(50),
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

    if (config.EMAIL_PROVIDER === 'smtp') {
      if (!config.SMTP_HOST) {
        context.addIssue({
          code: 'custom',
          path: ['SMTP_HOST'],
          message: 'Required for SMTP.',
        });
      }
      if (!config.MAIL_FROM) {
        context.addIssue({
          code: 'custom',
          path: ['MAIL_FROM'],
          message: 'Required for SMTP.',
        });
      }
    }

    if (config.STORAGE_PROVIDER === 'cloudinary' && !config.CLOUDINARY_URL) {
      context.addIssue({
        code: 'custom',
        path: ['CLOUDINARY_URL'],
        message: 'Required for Cloudinary storage.',
      });
    }

    // The assistant is optional everywhere, including production, so a missing
    // key only becomes a problem once a provider is named.
    if (config.AI_PROVIDER !== 'disabled') {
      if (!config.AI_API_KEY) {
        context.addIssue({
          code: 'custom',
          path: ['AI_API_KEY'],
          message: `Required for ${config.AI_PROVIDER}.`,
        });
      }
      if (!config.AI_MODEL) {
        context.addIssue({
          code: 'custom',
          path: ['AI_MODEL'],
          message: `Required for ${config.AI_PROVIDER}.`,
        });
      }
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
