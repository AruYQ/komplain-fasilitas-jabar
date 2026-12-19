import { describe, expect, it } from 'vitest';
import { resolveApiErrorMessage } from '../api-error';
import { DICTIONARIES } from '../i18n';

describe('resolveApiErrorMessage', () => {
  it('maps a known code to the English dictionary message', () => {
    expect(
      resolveApiErrorMessage(
        {
          error: 'Masuk terlebih dahulu untuk memberi suara pada laporan.',
          code: 'vote_login_required',
        },
        'en',
      ),
    ).toBe(DICTIONARIES.en.errors.codes.vote_login_required);
    expect(resolveApiErrorMessage({ code: 'otp_invalid' }, 'en')).toBe(
      DICTIONARIES.en.errors.codes.otp_invalid,
    );
    expect(resolveApiErrorMessage({ code: 'rate_limited' }, 'en')).toContain('Too many requests');
  });

  it('keeps the specific Indonesian server message in the id locale', () => {
    // More specific than the code entry (field-level validation detail).
    expect(
      resolveApiErrorMessage(
        { error: 'Field title wajib berupa teks.', code: 'invalid_payload' },
        'id',
      ),
    ).toBe('Field title wajib berupa teks.');
    // Repository rejection reasons stay exact for Indonesian users.
    expect(
      resolveApiErrorMessage(
        { error: 'Laporan selesai terkunci untuk suara baru.', code: 'vote_failed' },
        'id',
      ),
    ).toBe('Laporan selesai terkunci untuk suara baru.');
  });

  it('uses the Indonesian dictionary entry when the server sent no message', () => {
    expect(resolveApiErrorMessage({ code: 'session_expired' }, 'id')).toBe(
      DICTIONARIES.id.errors.codes.session_expired,
    );
    expect(resolveApiErrorMessage({ code: 'comment_failed', error: '   ' }, 'id')).toBe(
      DICTIONARIES.id.errors.codes.comment_failed,
    );
  });

  it('falls back safely for unknown codes without leaking them', () => {
    expect(resolveApiErrorMessage({ code: '23505', error: 'duplicate key value' }, 'en')).toBe(
      DICTIONARIES.en.errors.codes.request_failed,
    );
    expect(
      resolveApiErrorMessage({ code: 'some_future_code' }, 'en', 'Could not save rating.'),
    ).toBe('Could not save rating.');
    // Indonesian users still get the server's own message for unknown codes.
    expect(resolveApiErrorMessage({ code: 'some_future_code', error: 'Pesan server.' }, 'id')).toBe(
      'Pesan server.',
    );
  });

  it('falls back for missing or malformed payloads', () => {
    expect(resolveApiErrorMessage(null, 'en')).toBe(DICTIONARIES.en.errors.codes.request_failed);
    expect(resolveApiErrorMessage(undefined, 'id')).toBe(
      DICTIONARIES.id.errors.codes.request_failed,
    );
    expect(resolveApiErrorMessage({}, 'en', 'Fallback.')).toBe('Fallback.');
    expect(resolveApiErrorMessage({ code: 42, error: 42 }, 'en')).toBe(
      DICTIONARIES.en.errors.codes.request_failed,
    );
    // Overlong server text is never shown verbatim.
    expect(resolveApiErrorMessage({ error: 'x'.repeat(301) }, 'id')).toBe(
      DICTIONARIES.id.errors.codes.request_failed,
    );
  });

  it('maps auth failures to specific messages, never the generic one', () => {
    // Wrong password (the screenshot bug): specific in both locales.
    expect(
      resolveApiErrorMessage(
        { error: 'Email atau kata sandi salah.', code: 'invalid_credentials' },
        'en',
      ),
    ).toBe('Invalid email or password.');
    expect(resolveApiErrorMessage({ code: 'invalid_credentials' }, 'id')).toBe(
      'Email atau kata sandi salah.',
    );
    // Locked account carries the wait time from details.
    expect(
      resolveApiErrorMessage({ code: 'account_locked', details: { minutes: 7 } }, 'en'),
    ).toContain('Try again in 7 minutes');
    expect(
      resolveApiErrorMessage({ code: 'otp_resend_cooldown', details: { seconds: 42 } }, 'en'),
    ).toBe('Wait 42 seconds before resending the OTP.');
    // Session ended because the password changed.
    expect(resolveApiErrorMessage({ code: 'session_password_changed' }, 'en')).toContain(
      'password was changed',
    );
    expect(resolveApiErrorMessage({ code: 'session_password_changed' }, 'id')).toContain(
      'kata sandi akun diganti',
    );
    expect(resolveApiErrorMessage({ code: 'email_unverified' }, 'en')).toContain(
      'not verified yet',
    );
    for (const code of [
      'invalid_credentials',
      'account_locked',
      'session_password_changed',
      'email_unverified',
      'username_taken',
      'otp_attempts_exceeded',
    ] as const) {
      expect(resolveApiErrorMessage({ code }, 'en')).not.toBe(
        DICTIONARIES.en.errors.codes.request_failed,
      );
    }
  });

  it('has ID and EN dictionary entries for every error code and common label', () => {
    expect(Object.keys(DICTIONARIES.en.errors.codes).sort()).toEqual(
      Object.keys(DICTIONARIES.id.errors.codes).sort(),
    );
    for (const message of Object.values(DICTIONARIES.en.errors.codes)) {
      expect(message.trim().length).toBeGreaterThan(0);
    }
    expect(Object.keys(DICTIONARIES.en.common).sort()).toEqual(
      Object.keys(DICTIONARIES.id.common).sort(),
    );
  });
});
