import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  getConfirmPasswordState,
  getEmailFormatState,
  getOtpCodeState,
  getPasswordChecks,
  getUsernameState,
} from '@/lib/auth-form-validation';

describe('auth live validation', () => {
  it('checks password strength and confirmation without treating empty as wrong', () => {
    expect(getPasswordChecks('').valid).toBe(false);
    expect(getPasswordChecks('Abcdefg1').valid).toBe(true);
    expect(getConfirmPasswordState('Abcdefg1', '')).toBe('neutral');
    expect(getConfirmPasswordState('Abcdefg1', 'Abcdefg1')).toBe('valid');
    expect(getConfirmPasswordState('Abcdefg1', 'Abc')).toBe('neutral');
    expect(getConfirmPasswordState('Abcdefg1', 'Abcdefg2')).toBe('invalid');
  });

  it('checks username, OTP, and email format only', () => {
    expect(getUsernameState('raka.bandung')).toBe('valid');
    expect(getUsernameState('RAKA!')).toBe('invalid');
    expect(getOtpCodeState('123456')).toBe('valid');
    expect(getOtpCodeState('12345')).toBe('invalid');
    expect(getEmailFormatState('warga@gmail.com').state).toBe('valid');
    expect(getEmailFormatState('warga@gmail.coo').suggestion).toBe('warga@gmail.com');
  });

  it('explains email verification versus optional sign-in 2FA in both languages', () => {
    const view = readFileSync('src/features/auth/AuthPageView.tsx', 'utf8');
    expect(view).toContain('Verifikasi email, lalu 2FA opsional');
    expect(view).toContain('Email verification, then optional 2FA');
    expect(view).toContain('Keamanan ekstra (2FA) untuk masuk kali ini');
    expect(view).toContain('Extra security (2FA) for this sign-in');
    expect(view).toContain('reg-password-confirm');
    expect(view).toContain('reset-confirm-status');
  });
});
