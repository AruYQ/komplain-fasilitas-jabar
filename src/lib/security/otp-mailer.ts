export interface OtpDeliveryResult {
  delivery: 'email' | 'sandbox';
  devOtpCode: string | null;
  sandboxReason?: 'missing_api_key' | 'resend_testing_sender_limit';
}

export class OtpDeliveryError extends Error {
  readonly code = 'otp_delivery_unavailable';
  constructor(
    message = 'Pengiriman email OTP belum tersedia. Coba lagi nanti atau hubungi pengelola.',
  ) {
    super(message);
    this.name = 'OtpDeliveryError';
  }
}

function isProduction(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

/** Sandbox OTP display is only for explicit non-production demo/dev mode. */
export function otpSandboxAllowed(): boolean {
  return !isProduction() && process.env.ENABLE_OTP_SANDBOX === 'true';
}

/**
 * Sends a 6-digit OTP email via Resend when `RESEND_API_KEY` and a verified
 * `OTP_FROM_EMAIL` sender are configured. Production fails closed: the OTP
 * is never returned to the client when email cannot be delivered. On-screen
 * sandbox OTP exists only with ENABLE_OTP_SANDBOX=true outside production.
 */
export function isOtpDeliveryConfigured(): boolean {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress = process.env.OTP_FROM_EMAIL?.trim();
  const senderIsTesting = !fromAddress || fromAddress.toLowerCase().includes('@resend.dev');
  return Boolean(apiKey) && !senderIsTesting;
}

export async function deliverOtpChallenge(input: {
  email: string;
  code: string;
  purpose: 'register' | 'login' | 'reset';
  displayName?: string;
  locale?: 'id' | 'en';
}): Promise<OtpDeliveryResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress = process.env.OTP_FROM_EMAIL?.trim();
  const senderIsTesting = !fromAddress || fromAddress.toLowerCase().includes('@resend.dev');
  if (!apiKey || senderIsTesting) {
    if (otpSandboxAllowed()) {
      return { delivery: 'sandbox', devOtpCode: input.code, sandboxReason: 'missing_api_key' };
    }
    throw new OtpDeliveryError();
  }
  const isEn = input.locale === 'en';
  const isReset = input.purpose === 'reset';
  const validMinutes = isReset ? 15 : 5;
  const subject = isReset
    ? isEn
      ? `Reset your Komplain Jabar password: ${input.code}`
      : `Kode Reset Kata Sandi Komplain Jabar: ${input.code}`
    : input.purpose === 'login'
      ? `Kode OTP Login Komplain Jabar: ${input.code}`
      : `Kode Verifikasi Akun Komplain Jabar: ${input.code}`;
  const greetingName = input.displayName?.trim() || 'Warga Jabar';
  const intro = isReset
    ? isEn
      ? 'use this 6-digit code to set a new password for your account'
      : 'gunakan kode 6 digit berikut untuk membuat kata sandi baru akun Anda'
    : 'gunakan kode OTP 6 digit berikut untuk melanjutkan verifikasi akun Anda';
  const ignoreNote = isReset
    ? isEn
      ? 'Never share this code. If you did not request a password reset, ignore this email — your password stays unchanged.'
      : 'Jangan bagikan kode ini kepada siapa pun. Jika bukan Anda yang meminta reset, abaikan email ini — kata sandi Anda tidak berubah.'
    : 'Jangan bagikan kode ini kepada siapa pun. Jika bukan Anda yang meminta, abaikan email ini.';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #111418;">
      <h2 style="margin: 0 0 12px; color: #0b6656;">Komplain Jabar</h2>
      <p style="margin: 0 0 16px; line-height: 1.5;">${isEn ? 'Hello' : 'Halo'} <strong>${greetingName.replace(/[<>&"]/g, '')}</strong>, ${intro} (${isEn ? `valid for ${validMinutes} minutes` : `berlaku ${validMinutes} menit`}):</p>
      <div style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 6px; padding: 14px 20px; background: #f0f2f5; border-radius: 10px; text-align: center; color: #111418; margin: 16px 0;">
        ${input.code}
      </div>
      <p style="margin: 16px 0 0; font-size: 13px; color: #54606d;">${ignoreNote}</p>
    </div>
  `.trim();

  const text = isEn
    ? `Hello ${greetingName},\n\nYour Komplain Jabar code: ${input.code} (valid for ${validMinutes} minutes).\n${ignoreNote}`
    : `Halo ${greetingName},\n\nKode Komplain Jabar Anda: ${input.code} (berlaku ${validMinutes} menit).\n${ignoreNote}`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [input.email],
      subject,
      html,
      text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (otpSandboxAllowed() && res.status === 403) {
      return {
        delivery: 'sandbox',
        devOtpCode: input.code,
        sandboxReason: 'resend_testing_sender_limit',
      };
    }
    void errText;
    throw new OtpDeliveryError(
      'Email OTP gagal terkirim. Periksa alamat email lalu coba kirim ulang.',
    );
  }

  return {
    delivery: 'email',
    devOtpCode: null,
  };
}
