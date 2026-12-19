import { validateEmailAddress } from '@/lib/email-address';

export type LiveFieldState = 'neutral' | 'valid' | 'invalid';

export interface PasswordChecks {
  hasLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  score: number;
  valid: boolean;
}

export function getPasswordChecks(password: string): PasswordChecks {
  const hasLength = password.length >= 8 && password.length <= 128;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const score = [hasLength, hasUpper, hasLower, hasNumber].filter(Boolean).length;
  return { hasLength, hasUpper, hasLower, hasNumber, score, valid: score === 4 };
}

export function getConfirmPasswordState(password: string, confirmation: string): LiveFieldState {
  if (!confirmation) return 'neutral';
  if (confirmation === password) return 'valid';
  // Still typing the beginning of the password: do not flash red yet.
  if (password.startsWith(confirmation)) return 'neutral';
  return 'invalid';
}

export function getUsernameState(username: string): LiveFieldState {
  if (!username) return 'neutral';
  return /^[a-z0-9._-]{3,24}$/.test(username) ? 'valid' : 'invalid';
}

export function getOtpCodeState(code: string): LiveFieldState {
  if (!code) return 'neutral';
  return /^\d{6}$/.test(code) ? 'valid' : 'invalid';
}

export function getEmailFormatState(email: string): {
  state: LiveFieldState;
  suggestion: string | null;
} {
  if (!email.trim()) return { state: 'neutral', suggestion: null };
  const result = validateEmailAddress(email);
  return {
    state: result.valid ? 'valid' : 'invalid',
    suggestion: result.suggestion,
  };
}
