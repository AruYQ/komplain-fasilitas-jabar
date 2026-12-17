import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAdminBootstrapEmail } from '@/lib/security/admin-bootstrap';
import { deliverOtpChallenge } from '@/lib/security/otp-mailer';
import { getSupabaseBridgeSecret, hasSupabaseServerWriteAccess } from '@/lib/supabase/config';
import {
  isUuid,
  toDeterministicUuid,
  toSupabaseReportUuid,
  toSupabaseUserUuid,
} from '@/lib/supabase/uuid';
import {
  AUTO_VERIFY_PHOTO_VOTES,
  AUTO_VERIFY_TEXT_VOTES,
  buildRegionRatingSummaryFromList,
  detectSensitiveOrSpamReason,
} from '@/features/reports/shared';

describe('Supabase UUID & shared domain helpers', () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevBridge = process.env.SUPABASE_BRIDGE_SECRET;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
    process.env.SUPABASE_BRIDGE_SECRET = prevBridge;
    process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
  });

  it('deterministically maps legacy demo/seed IDs into valid UUIDs and passes valid UUIDs unchanged', () => {
    const u1 = toSupabaseUserUuid('dummy-warga-1');
    const u2 = toSupabaseUserUuid('dummy-warga-1');
    const r1 = toSupabaseReportUuid('seed-bandung-jalan-1');

    expect(isUuid(u1)).toBe(true);
    expect(u1).toBe(u2);
    expect(isUuid(r1)).toBe(true);
    expect(toDeterministicUuid('kfj:user', 'A3F7A9C1-1234-4123-8123-1234567890AB')).toBe(
      'a3f7a9c1-1234-4123-8123-1234567890ab',
    );
  });

  it('reports server write access only when Supabase public config and bridge or service secret exist', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    delete process.env.SUPABASE_BRIDGE_SECRET;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    expect(hasSupabaseServerWriteAccess()).toBe(false);

    process.env.SUPABASE_BRIDGE_SECRET = 'a'.repeat(48);
    expect(getSupabaseBridgeSecret()).toBe('a'.repeat(48));
    expect(hasSupabaseServerWriteAccess()).toBe(true);
  });

  it('preserves auto-verify thresholds, PII/spam guard, and honest rating summaries', () => {
    expect(AUTO_VERIFY_PHOTO_VOTES).toBe(5);
    expect(AUTO_VERIFY_TEXT_VOTES).toBe(10);
    expect(detectSensitiveOrSpamReason('Jalan rusak', 'Hubungi 081234567890 segera')).toContain(
      'nomor telepon',
    );
    expect(detectSensitiveOrSpamReason('Jalan rusak', 'NIK 3273010101900001')).toContain('NIK');

    const emptySummary = buildRegionRatingSummaryFromList([], 'kota-banjar', null, true);
    expect(emptySummary.averageScore).toBeNull();
    expect(emptySummary.totalRatings).toBe(0);
    expect(emptySummary.isSmallSample).toBe(false);
  });

  it('matches bootstrap admin emails case-insensitively and degrades gracefully on Resend sandbox 403', async () => {
    const prevAdmin = process.env.ADMIN_BOOTSTRAP_EMAILS;
    const prevResend = process.env.RESEND_API_KEY;
    const prevFrom = process.env.OTP_FROM_EMAIL;
    process.env.ADMIN_BOOTSTRAP_EMAILS = 'verayq4@gmail.com, mod@jabar.id';
    expect(isAdminBootstrapEmail('VerayQ4@gmail.com')).toBe(true);
    expect(isAdminBootstrapEmail('warga@gmail.com')).toBe(false);

    process.env.RESEND_API_KEY = 're_test_key';
    delete process.env.OTP_FROM_EMAIL;
    process.env.ENABLE_OTP_SANDBOX = 'true';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('You can only send testing emails', { status: 403 }));

    const result = await deliverOtpChallenge({
      email: 'judge@example.com',
      code: '123456',
      purpose: 'register',
    });
    expect(result.delivery).toBe('sandbox');
    expect(result.devOtpCode).toBe('123456');

    fetchSpy.mockRestore();
    process.env.ADMIN_BOOTSTRAP_EMAILS = prevAdmin;
    process.env.RESEND_API_KEY = prevResend;
    process.env.OTP_FROM_EMAIL = prevFrom;
  });
});
