import { describe, expect, it } from 'vitest';
import {
  changePasswordSchema,
  emailSchema,
  loginSchema,
  passwordSchema,
  registerSchema,
} from './auth-schemas';

describe('email and password rules', () => {
  it('trims and accepts a valid email but rejects shapes that cannot deliver', () => {
    expect(emailSchema.parse(' Work@Example.com ')).toBe('Work@Example.com');
    expect(() => emailSchema.parse('not-an-email')).toThrow();
    expect(() => emailSchema.parse('')).toThrow();
  });

  it('enforces the same password policy as the backend', () => {
    expect(() => passwordSchema.parse('short1A')).toThrow(); // 7 chars
    expect(passwordSchema.parse('sunrise7')).toBe('sunrise7'); // exactly 8 chars
    expect(() => passwordSchema.parse('alllettersnodigit')).toThrow(); // no number
    expect(() => passwordSchema.parse('123456789012')).toThrow(); // no letter
    expect(passwordSchema.parse('Strawberry4Pie')).toBe('Strawberry4Pie');
  });

  it('keeps login deliberately lax (existence should not leak via rules)', () => {
    expect(loginSchema.parse({ email: 'a@b.co', password: 'anything' })).toBeTruthy();
    expect(() => loginSchema.parse({ email: 'a@b.co', password: '' })).toThrow();
  });
});

describe('register and change-password cross-field validation', () => {
  const valid = {
    fullName: 'Ada Lovelace',
    email: 'ada@example.com',
    password: 'Strawberry4Pie',
    confirmPassword: 'Strawberry4Pie',
  };

  it('accepts a consistent registration and requires a real name', () => {
    expect(registerSchema.parse(valid)).toMatchObject({ fullName: 'Ada Lovelace' });
    expect(() => registerSchema.parse({ ...valid, fullName: 'A' })).toThrow();
  });

  it('reports mismatched confirmations on the confirmPassword field', () => {
    let error;
    try {
      registerSchema.parse({ ...valid, confirmPassword: 'Different4Word' });
    } catch (caught) {
      error = caught;
    }
    expect(error.issues[0].path).toEqual(['confirmPassword']);
    expect(error.issues[0].message).toBe('Passwords do not match.');
  });

  it('blocks reusing the current password when changing it', () => {
    expect(() =>
      changePasswordSchema.parse({
        currentPassword: 'Strawberry4Pie',
        newPassword: 'Strawberry4Pie',
        confirmPassword: 'Strawberry4Pie',
      }),
    ).toThrow();
    expect(
      changePasswordSchema.parse({
        currentPassword: 'Strawberry4Pie',
        newPassword: 'BlueMuffin7Tea',
        confirmPassword: 'BlueMuffin7Tea',
      }),
    ).toBeTruthy();
  });
});
