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
export async function deliverOtpChallenge(input: {
  email: string;
  code: string;
  purpose: 'register' | 'login';
  displayName?: string;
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
  const subject =
    input.purpose === 'login'
      ? `Kode OTP Login Komplain Jabar: ${input.code}`
      : `Kode Verifikasi Akun Komplain Jabar: ${input.code}`;
  const greetingName = input.displayName?.trim() || 'Warga Jabar';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #111418;">
      <h2 style="margin: 0 0 12px; color: #0b6656;">Komplain Jabar</h2>
      <p style="margin: 0 0 16px; line-height: 1.5;">Halo <strong>${greetingName.replace(/[<>&"]/g, '')}</strong>, gunakan kode OTP 6 digit berikut untuk melanjutkan verifikasi akun Anda (berlaku 5 menit):</p>
      <div style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 6px; padding: 14px 20px; background: #f0f2f5; border-radius: 10px; text-align: center; color: #111418; margin: 16px 0;">
        ${input.code}
      </div>
      <p style="margin: 16px 0 0; font-size: 13px; color: #54606d;">Jangan bagikan kode ini kepada siapa pun. Jika bukan Anda yang meminta, abaikan email ini.</p>
    </div>
  `.trim();

  const text = `Halo ${greetingName},\n\nKode OTP Komplain Jabar Anda: ${input.code} (berlaku 5 menit).\nJangan bagikan kode ini kepada siapa pun.`;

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
