import { z } from 'zod';

const email = z.string().trim().toLowerCase().email().max(255);
const password = z
  .string()
  .min(12, 'Password must contain at least 12 characters.')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter.')
  .regex(/\d/, 'Password must contain a number.');
const actionToken = z.string().min(32).max(200);

function isValidTimezone(value) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email,
  password,
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});

export const emailSchema = z.object({ email });
export const verifyEmailSchema = z.object({ token: actionToken });
export const resetPasswordSchema = z.object({ token: actionToken, password });

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100).optional(),
    timezone: z.string().min(1).max(64).refine(isValidTimezone, 'Invalid time zone.').optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one profile field.');

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: password,
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    message: 'New password must differ from the current password.',
    path: ['newPassword'],
  });
