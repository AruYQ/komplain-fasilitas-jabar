'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BrandLogo } from '@/components/nav/BrandLogo';
import { PrivacyPageView, TermsPageView } from '@/features/legal/LegalPagesView';
import { RulesPageView } from '@/features/rules/RulesPageView';
import { WEST_JAVA_REGIONS } from '@/lib/constants';
import {
  EMAIL_DOMAIN_PRESETS,
  composeEmail,
  parseEmailInput,
  validateEmailAddress,
  type EmailDomainPresetId,
  type EmailParts,
} from '@/lib/email-address';
import {
  setAuthenticatedClientUser,
  signOutEverywhere,
  useDummyUser,
  type ClientAuthUser,
} from '@/lib/dummy-auth';
import { resolveApiErrorMessage } from '@/lib/api-error';
import {
  getConfirmPasswordState,
  getEmailFormatState,
  getOtpCodeState,
  getPasswordChecks,
  getUsernameState,
  type LiveFieldState,
} from '@/lib/auth-form-validation';
import { useI18n } from '@/lib/preferences-store';
import { applyTheme, useTheme } from '@/lib/theme-store';
import { pushToast } from '@/lib/toast-store';
import styles from './AuthPageView.module.css';

interface AuthPageViewProps {
  initialMode: 'login' | 'register' | 'forgot';
}

interface OtpChallengeState {
  email: string;
  purpose: 'login' | 'register';
  emailVerified?: boolean;
  devOtpCode: string | null;
  sandboxReason?: 'missing_api_key' | 'resend_testing_sender_limit';
}

const OTP_LENGTH = 6;
const OTP_RESEND_SECONDS = 45;
const EMPTY_OTP_DIGITS = ['', '', '', '', '', ''];

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.3C.5 8.2 0 10.1 0 12s.5 3.8 1.3 5.4l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.5-3.5C18 1.1 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"
      />
    </svg>
  );
}

async function resolveClientProfile(directUser: unknown): Promise<ClientAuthUser | null> {
  if (directUser && typeof directUser === 'object') {
    return directUser as ClientAuthUser;
  }
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { user?: ClientAuthUser | null };
    return payload.user ?? null;
  } catch {
    return null;
  }
}

const VALIDATION_DEBOUNCE_MS = 500;

/** Validation verdicts wait until typing pauses, like large apps do. */
function useDebouncedValue<T>(value: T, delayMs = VALIDATION_DEBOUNCE_MS): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function FieldStatus({
  id,
  state,
  children,
}: {
  id: string;
  state: LiveFieldState;
  children: React.ReactNode;
}) {
  return (
    <span
      id={id}
      className={`${styles.fieldStatus} ${
        state === 'valid'
          ? styles.fieldStatusValid
          : state === 'invalid'
            ? styles.fieldStatusInvalid
            : ''
      }`}
      aria-live="polite"
    >
      <span aria-hidden="true">{state === 'valid' ? '✓' : state === 'invalid' ? '!' : '•'}</span>
      <span>{children}</span>
    </span>
  );
}

function PasswordStrength({ password, isEn }: { password: string; isEn: boolean }) {
  const debouncedPassword = useDebouncedValue(password);
  const checks = getPasswordChecks(debouncedPassword);
  const label =
    debouncedPassword.length === 0
      ? isEn
        ? 'Not entered yet'
        : 'Belum diisi'
      : checks.score <= 1
        ? isEn
          ? 'Weak'
          : 'Lemah'
        : checks.score === 2
          ? isEn
            ? 'Fair'
            : 'Cukup'
          : checks.score === 3
            ? isEn
              ? 'Good'
              : 'Baik'
            : isEn
              ? 'Strong — meets the requirements'
              : 'Kuat — memenuhi syarat';
  const criteria = [
    [checks.hasLength, isEn ? '8–128 characters' : '8–128 karakter'],
    [checks.hasUpper, isEn ? 'Uppercase' : 'Huruf besar'],
    [checks.hasLower, isEn ? 'Lowercase' : 'Huruf kecil'],
    [checks.hasNumber, isEn ? 'Number' : 'Angka'],
  ] as const;
  return (
    <div className={styles.strengthBox} aria-live="polite">
      <div className={styles.strengthRow}>
        <div className={styles.strengthBars} aria-hidden="true">
          {[1, 2, 3, 4].map((segment) => {
            const active = checks.score >= segment;
            const toneClass = !active
              ? ''
              : checks.score === 4
                ? styles.strengthBarStrong
                : checks.score >= 2
                  ? styles.strengthBarFair
                  : styles.strengthBarWeak;
            return <span key={segment} className={`${styles.strengthBar} ${toneClass}`} />;
          })}
        </div>
        <span
          className={`${styles.strengthLabel} ${
            password.length === 0
              ? styles.strengthLabelNeutral
              : checks.score === 4
                ? styles.strengthLabelStrong
                : checks.score >= 2
                  ? styles.strengthLabelMedium
                  : styles.strengthLabelWeak
          }`}
        >
          {label}
        </span>
      </div>
      <ul className={styles.strengthCriteria}>
        {criteria.map(([met, text]) => (
          <li key={text} className={`${styles.criterionItem} ${met ? styles.criterionMet : ''}`}>
            <span aria-hidden="true">{met ? '✓' : '•'}</span>
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EmailDomainField({
  id,
  label,
  value,
  onChange,
  isEn,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (email: string) => void;
  isEn: boolean;
}) {
  const [parts, setParts] = useState<EmailParts>(() =>
    value.includes('@')
      ? parseEmailInput(value, 'gmail.com')
      : { localPart: value, domain: 'gmail.com', presetId: 'gmail' },
  );

  const emit = (next: EmailParts) => {
    setTouched(true);
    setParts(next);
    onChange(composeEmail(next));
  };

  const handleLocalChange = (typed: string) => {
    // Typing/pasting a full address replaces the locked suffix with the
    // typed domain (custom mode) instead of doubling the suffix.
    emit(parseEmailInput(typed, parts.domain || 'gmail.com'));
  };

  const handlePreset = (presetId: EmailDomainPresetId) => {
    const preset = EMAIL_DOMAIN_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    if (presetId === 'custom') {
      emit({
        localPart: parts.localPart,
        domain: parts.presetId === 'custom' ? parts.domain : '',
        presetId: 'custom',
      });
    } else {
      emit({ localPart: parts.localPart, domain: preset.domain, presetId });
    }
  };

  const [touched, setTouched] = useState(false);
  const [blurred, setBlurred] = useState(false);
  const fullEmail = composeEmail(parts);
  const debouncedEmail = useDebouncedValue(fullEmail);
  const validation = parts.localPart && parts.domain ? validateEmailAddress(debouncedEmail) : null;
  const format = getEmailFormatState(debouncedEmail);
  const showError = Boolean(
    touched && blurred && validation && !validation.valid && parts.localPart,
  );
  const showValid = Boolean(touched && debouncedEmail === fullEmail && format.state === 'valid');

  return (
    <div className={styles.fieldGroup}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.emailDomainWrap}>
        <input
          id={id}
          type="text"
          inputMode="email"
          required
          autoComplete="username"
          className={`${styles.input} ${styles.emailLocalInput}`}
          placeholder={isEn ? 'your.name' : 'nama.anda'}
          value={parts.localPart}
          onChange={(event) => handleLocalChange(event.target.value)}
          onBlur={() => setBlurred(true)}
          aria-describedby={`${id}-hint`}
          aria-invalid={showError || undefined}
        />
        {parts.presetId === 'custom' ? (
          <>
            <span className={styles.emailAtSign} aria-hidden="true">
              @
            </span>
            <input
              id={`${id}-domain`}
              type="text"
              inputMode="url"
              required
              autoComplete="off"
              className={`${styles.input} ${styles.emailDomainInput}`}
              placeholder="binus.ac.id"
              value={parts.domain}
              onBlur={() => setBlurred(true)}
              aria-describedby={`${id}-hint`}
              aria-invalid={showError || undefined}
              onChange={(event) =>
                emit({
                  localPart: parts.localPart,
                  domain:
                    event.target.value.trim().toLowerCase().replace(/^@/, '').split('@')[0] ?? '',
                  presetId: 'custom',
                })
              }
              aria-label={isEn ? 'Organization email domain' : 'Domain email organisasi'}
            />
          </>
        ) : (
          <span className={styles.emailLockedSuffix} aria-hidden="true">
            @{parts.domain}
          </span>
        )}
      </div>
      <div
        className={styles.emailPresetRow}
        role="group"
        aria-label={isEn ? 'Email domain' : 'Domain email'}
      >
        {EMAIL_DOMAIN_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`${styles.emailPresetBtn} ${parts.presetId === preset.id ? styles.emailPresetBtnActive : ''}`}
            aria-pressed={parts.presetId === preset.id}
            onClick={() => handlePreset(preset.id)}
          >
            {preset.id === 'custom' ? (isEn ? 'Organization' : 'Organisasi') : preset.label}
          </button>
        ))}
      </div>
      {showError || showValid ? (
        <FieldStatus id={`${id}-hint`} state={showValid ? 'valid' : 'invalid'}>
          {showValid
            ? isEn
              ? 'Email format looks valid. This does not check whether an account exists.'
              : 'Format email valid. Ini tidak memeriksa apakah akunnya ada.'
            : format.suggestion
              ? isEn
                ? `Possible typo. Did you mean ${format.suggestion}?`
                : `Sepertinya salah ketik. Maksud Anda ${format.suggestion}?`
              : isEn
                ? 'Check the email format and domain.'
                : 'Periksa format dan domain email.'}
        </FieldStatus>
      ) : (
        <span id={`${id}-hint`} className={styles.fieldHint}>
          {isEn
            ? 'Or paste a full email to use its domain.'
            : 'Atau tempel email penuh untuk domain lain.'}
        </span>
      )}
    </div>
  );
}

export function AuthPageView({ initialMode }: AuthPageViewProps) {
  const router = useRouter();
  const activeUser = useDummyUser();
  const theme = useTheme();
  const { locale, t, setLocale } = useI18n();
  const isEn = locale === 'en';
  // Mode is local state seeded from the route: switching tabs must not
  // navigate (a route change replays the loading skeleton every time).
  // The URL is kept in sync with history.replaceState so /masuk and
  // /daftar stay shareable and the back button still works via popstate.
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const isLogin = mode === 'login';
  const isForgot = mode === 'forgot';

  const switchMode = (next: 'login' | 'register' | 'forgot') => {
    if (next === mode) return;
    setMode(next);
    setErrorMessage(null);
    setGooglePanelOpen(false);
    const path = next === 'login' ? '/masuk' : next === 'register' ? '/daftar' : '/lupa-password';
    window.history.replaceState(null, '', path);
  };

  useEffect(() => {
    document.title =
      mode === 'login'
        ? 'Masuk Akun — Komplain Jabar'
        : mode === 'register'
          ? 'Daftar Akun Warga — Komplain Jabar'
          : 'Lupa Kata Sandi — Komplain Jabar';
  }, [mode]);

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname.startsWith('/daftar')) setMode('register');
      else if (window.location.pathname.startsWith('/lupa-password')) setMode('forgot');
      else if (window.location.pathname.startsWith('/masuk')) setMode('login');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [requireOtp2fa, setRequireOtp2fa] = useState(false);

  // Forgot-password state: request code -> enter code + new password -> done
  const [forgotStep, setForgotStep] = useState<'request' | 'reset' | 'done'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);
  const [forgotCooldown, setForgotCooldown] = useState(0);
  const [forgotDevCode, setForgotDevCode] = useState<string | null>(null);

  // Register form state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [regionSlug, setRegionSlug] = useState('kota-bandung');
  const [registerPassword, setRegisterPassword] = useState('');
  const [registerPasswordConfirm, setRegisterPasswordConfirm] = useState('');
  const [usernameBlurred, setUsernameBlurred] = useState(false);
  const [displayNameBlurred, setDisplayNameBlurred] = useState(false);
  const [showRegisterPw, setShowRegisterPw] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Google Auth / local sandbox panel state
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googlePanelOpen, setGooglePanelOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');
  const [googleDisplayName, setGoogleDisplayName] = useState('');
  const [googleRegionSlug, setGoogleRegionSlug] = useState('kota-bandung');
  const [googleTermsAccepted, setGoogleTermsAccepted] = useState(false);

  // OTP challenge state
  const [otpState, setOtpState] = useState<OtpChallengeState | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(EMPTY_OTP_DIGITS);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendingOtp, setResendingOtp] = useState(false);
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Shared submit, error, & in-place legal modal state
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [legalModalDoc, setLegalModalDoc] = useState<'terms' | 'privacy' | 'rules' | null>(null);

  useEffect(() => {
    if (!legalModalDoc) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLegalModalDoc(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [legalModalDoc]);

  // 45s OTP resend countdown (updates only asynchronously via interval callback)
  useEffect(() => {
    if (!otpState || resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpState, resendCooldown]);

  useEffect(() => {
    if (forgotCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setForgotCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [forgotCooldown]);

  const passwordChecks = getPasswordChecks(registerPassword);
  const resetPasswordChecks = getPasswordChecks(resetPassword);
  const debouncedRegisterConfirm = useDebouncedValue(registerPasswordConfirm);
  const debouncedResetConfirm = useDebouncedValue(resetPasswordConfirm);
  const debouncedUsername = useDebouncedValue(username);
  const debouncedResetCode = useDebouncedValue(resetCode);
  const debouncedLoginEmail = useDebouncedValue(loginEmail);
  const registerConfirmState = getConfirmPasswordState(registerPassword, debouncedRegisterConfirm);
  const resetConfirmState = getConfirmPasswordState(resetPassword, debouncedResetConfirm);
  const usernameState = getUsernameState(debouncedUsername);
  const resetCodeState = getOtpCodeState(debouncedResetCode);
  const loginEmailFormat = getEmailFormatState(debouncedLoginEmail);

  const completeSignIn = async (directUser: unknown) => {
    const profile = await resolveClientProfile(directUser);
    if (profile) {
      setAuthenticatedClientUser(profile);
    }
    const name = profile?.displayName ?? t.common.citizen;
    pushToast(isEn ? `Signed in as ${name}.` : `Selamat datang, ${name}.`);
    router.push('/');
    router.refresh();
  };

  const enterOtpChallenge = (challenge: OtpChallengeState) => {
    setOtpState(challenge);
    setOtpDigits(EMPTY_OTP_DIGITS);
    setResendCooldown(OTP_RESEND_SECONDS);
    setErrorMessage(null);
    requestAnimationFrame(() => {
      otpInputRefs.current[0]?.focus();
    });
  };

  const handleGoogleButtonClick = async () => {
    setErrorMessage(null);
    if (googlePanelOpen) {
      setGooglePanelOpen(false);
      return;
    }

    setGoogleLoading(true);
    try {
      const response = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await response.json().catch(() => ({}))) as {
        redirectUrl?: string;
        user?: ClientAuthUser;
        error?: string;
        code?: string;
      };

      if (data.redirectUrl) {
        window.location.assign(data.redirectUrl);
        return;
      }

      if (response.ok && data.user) {
        await completeSignIn(data.user);
        return;
      }

      // Local/sandbox mode: open inline Google verification form cleanly
      setGooglePanelOpen(true);
    } catch {
      setErrorMessage(
        isEn
          ? 'Unable to connect to Google authentication service.'
          : 'Gagal terhubung ke layanan autentikasi Google.',
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleSandboxSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (!googleTermsAccepted) {
      setErrorMessage(
        isEn
          ? 'You must agree to the Terms & Conditions and Privacy Policy.'
          : 'Anda wajib menyetujui Syarat & Ketentuan serta Kebijakan Privasi.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: googleEmail.trim(),
          displayName: googleDisplayName.trim(),
          regionSlug: googleRegionSlug,
          termsAccepted: googleTermsAccepted,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        redirectUrl?: string;
        user?: ClientAuthUser;
        error?: string;
        code?: string;
      };

      if (data.redirectUrl) {
        window.location.assign(data.redirectUrl);
        return;
      }

      if (!response.ok) {
        setErrorMessage(
          resolveApiErrorMessage(
            data,
            locale,
            isEn ? 'Google sign-in failed. Check your details.' : 'Gagal masuk dengan Google.',
          ),
        );
        return;
      }

      await completeSignIn(data.user);
    } catch {
      setErrorMessage(
        isEn
          ? 'Network error while signing in with Google.'
          : 'Gangguan jaringan saat masuk Google.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
          requireOtp2fa,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        status?: 'authenticated' | 'otp_required';
        email?: string;
        devOtpCode?: string;
        sandboxReason?: 'missing_api_key' | 'resend_testing_sender_limit';
        emailVerified?: boolean;
        user?: ClientAuthUser;
        error?: string;
        code?: string;
        details?: Record<string, number>;
      };

      if (!response.ok) {
        setErrorMessage(
          resolveApiErrorMessage(
            data,
            locale,
            isEn ? 'Invalid email or password.' : 'Email atau kata sandi salah.',
          ),
        );
        return;
      }

      if (data.status === 'otp_required') {
        enterOtpChallenge({
          email: data.email ?? loginEmail.trim().toLowerCase(),
          purpose: 'login',
          emailVerified: data.emailVerified,
          devOtpCode: typeof data.devOtpCode === 'string' ? data.devOtpCode : null,
          sandboxReason: data.sandboxReason,
        });
        pushToast(
          data.emailVerified === false
            ? isEn
              ? 'Your email is not verified yet. Enter the 6-digit verification code we sent to your email.'
              : 'Email Anda belum terverifikasi. Masukkan kode verifikasi 6 digit yang kami kirim ke email Anda.'
            : isEn
              ? '6-digit verification code sent.'
              : 'Kode verifikasi OTP 6 digit telah dikirim.',
        );
        return;
      }

      await completeSignIn(data.user);
    } catch {
      setErrorMessage(
        isEn ? 'Network error while signing in.' : 'Gangguan jaringan saat memproses login.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (!termsAccepted) {
      setErrorMessage(
        isEn
          ? 'You must accept the Terms & Conditions and Privacy Policy.'
          : 'Anda wajib menyetujui Syarat & Ketentuan serta Kebijakan Privasi.',
      );
      return;
    }

    if (registerPasswordConfirm !== registerPassword) {
      setErrorMessage(
        isEn ? 'Password confirmation does not match.' : 'Konfirmasi kata sandi tidak sama.',
      );
      return;
    }
    if (passwordChecks.score < 4) {
      setErrorMessage(
        isEn
          ? 'Password must be at least 8 characters and include uppercase, lowercase, and a number.'
          : 'Kata sandi wajib minimal 8 karakter dengan huruf besar, huruf kecil, dan angka.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: displayName.trim(),
          username: username.trim().toLowerCase(),
          email: registerEmail.trim(),
          regionSlug,
          password: registerPassword,
          termsAccepted,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        requiresOtp?: boolean;
        email?: string;
        devOtpCode?: string;
        sandboxReason?: 'missing_api_key' | 'resend_testing_sender_limit';
        user?: ClientAuthUser;
        error?: string;
        code?: string;
      };

      if (!response.ok) {
        setErrorMessage(
          resolveApiErrorMessage(
            data,
            locale,
            isEn ? 'Registration failed.' : 'Gagal mendaftarkan akun.',
          ),
        );
        return;
      }

      if (data.requiresOtp) {
        enterOtpChallenge({
          email: data.email ?? registerEmail.trim().toLowerCase(),
          purpose: 'register',
          emailVerified: false,
          devOtpCode: typeof data.devOtpCode === 'string' ? data.devOtpCode : null,
          sandboxReason: data.sandboxReason,
        });
        pushToast(
          isEn
            ? 'Account created. Enter the 6-digit OTP code.'
            : 'Pendaftaran berhasil. Masukkan kode OTP 6 digit.',
        );
        return;
      }

      await completeSignIn(data.user);
    } catch {
      setErrorMessage(
        isEn ? 'Network error during registration.' : 'Gangguan jaringan saat mendaftar.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpInputChange = (index: number, rawValue: string) => {
    const digitsOnly = rawValue.replace(/\D/g, '');
    if (digitsOnly.length > 1) {
      const startIndex = digitsOnly.length >= OTP_LENGTH ? 0 : index;
      const next = [...otpDigits];
      for (
        let offset = 0;
        offset < digitsOnly.length && startIndex + offset < OTP_LENGTH;
        offset++
      ) {
        next[startIndex + offset] = digitsOnly.charAt(offset);
      }
      setOtpDigits(next);
      const focusIdx = Math.min(OTP_LENGTH - 1, startIndex + digitsOnly.length - 1);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = digitsOnly;
    setOtpDigits(next);
    if (digitsOnly && index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace') {
      const current = otpDigits[index] ?? '';
      if (current) {
        const next = [...otpDigits];
        next[index] = '';
        setOtpDigits(next);
        event.preventDefault();
        return;
      }
      if (index > 0) {
        const next = [...otpDigits];
        next[index - 1] = '';
        setOtpDigits(next);
        otpInputRefs.current[index - 1]?.focus();
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
      return;
    }

    if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      event.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (index: number, event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '');
    if (!pasted) return;
    const startIndex = pasted.length >= OTP_LENGTH ? 0 : index;
    const next = [...otpDigits];
    for (let offset = 0; offset < pasted.length && startIndex + offset < OTP_LENGTH; offset++) {
      next[startIndex + offset] = pasted.charAt(offset);
    }
    setOtpDigits(next);
    const focusIdx = Math.min(OTP_LENGTH - 1, startIndex + pasted.length - 1);
    otpInputRefs.current[focusIdx]?.focus();
  };

  const handleAutoFillDevOtp = () => {
    if (!otpState?.devOtpCode) return;
    const clean = otpState.devOtpCode.replace(/\D/g, '').slice(0, OTP_LENGTH);
    const filled = Array.from({ length: OTP_LENGTH }, (_, idx) => clean.charAt(idx) || '');
    setOtpDigits(filled);
    otpInputRefs.current[OTP_LENGTH - 1]?.focus();
  };

  const handleResendOtp = async () => {
    if (!otpState || resendCooldown > 0 || resendingOtp) return;
    setErrorMessage(null);
    setResendingOtp(true);

    try {
      const response = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: otpState.email,
          purpose: otpState.purpose,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        devOtpCode?: string;
        sandboxReason?: 'missing_api_key' | 'resend_testing_sender_limit';
        error?: string;
        code?: string;
      };

      if (!response.ok) {
        setErrorMessage(
          resolveApiErrorMessage(
            data,
            locale,
            isEn ? 'Unable to resend OTP.' : 'Gagal mengirim ulang OTP.',
          ),
        );
        return;
      }

      setOtpState((prev) =>
        prev
          ? {
              ...prev,
              devOtpCode: typeof data.devOtpCode === 'string' ? data.devOtpCode : prev.devOtpCode,
              sandboxReason: data.sandboxReason ?? prev.sandboxReason,
            }
          : null,
      );
      setOtpDigits(EMPTY_OTP_DIGITS);
      setResendCooldown(OTP_RESEND_SECONDS);
      pushToast(isEn ? 'New OTP code sent.' : 'Kode OTP baru telah dikirim.');
      otpInputRefs.current[0]?.focus();
    } catch {
      setErrorMessage(
        isEn ? 'Network error while resending OTP.' : 'Gangguan jaringan saat mengirim ulang OTP.',
      );
    } finally {
      setResendingOtp(false);
    }
  };

  const handleVerifyOtpSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!otpState || submitting) return;
    const code = otpDigits.join('');
    if (!/^\d{6}$/.test(code)) {
      setErrorMessage(
        isEn
          ? 'Please enter the full 6-digit OTP code.'
          : 'Masukkan 6 digit kode OTP secara lengkap.',
      );
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: otpState.email,
          code,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        status?: string;
        user?: ClientAuthUser;
        error?: string;
        code?: string;
      };

      if (!response.ok) {
        setErrorMessage(
          resolveApiErrorMessage(
            data,
            locale,
            isEn ? 'Invalid or expired OTP code.' : 'Kode OTP tidak valid atau kedaluwarsa.',
          ),
        );
        return;
      }

      await completeSignIn(data.user);
    } catch {
      setErrorMessage(
        isEn ? 'Network error while verifying OTP.' : 'Gangguan jaringan saat verifikasi OTP.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    const email = forgotEmail.trim().toLowerCase();
    const check = validateEmailAddress(email);
    if (!check.valid) {
      setErrorMessage(
        check.error ?? (isEn ? 'Invalid email address.' : 'Alamat email tidak valid.'),
      );
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, locale }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        devOtpCode?: string;
        resendCooldownSec?: number;
      };
      if (!response.ok) {
        setErrorMessage(
          resolveApiErrorMessage(
            data,
            locale,
            isEn
              ? 'Could not process the reset request.'
              : 'Permintaan reset belum dapat diproses.',
          ),
        );
        return;
      }
      setForgotDevCode(data.devOtpCode ?? null);
      setForgotCooldown(data.resendCooldownSec ?? 60);
      setForgotStep('reset');
    } catch {
      setErrorMessage(
        isEn
          ? 'Network error while requesting a reset code.'
          : 'Gangguan jaringan saat meminta kode reset.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    if (!/^\d{6}$/.test(resetCode.trim())) {
      setErrorMessage(
        isEn ? 'Enter the 6-digit code from your email.' : 'Masukkan kode 6 digit dari email Anda.',
      );
      return;
    }
    if (!resetPasswordChecks.valid) {
      setErrorMessage(
        isEn
          ? 'New password must be 8–128 characters with uppercase, lowercase, and a number.'
          : 'Kata sandi baru wajib 8–128 karakter dengan huruf besar, huruf kecil, dan angka.',
      );
      return;
    }
    if (resetPassword !== resetPasswordConfirm) {
      setErrorMessage(
        isEn ? 'The new passwords do not match.' : 'Kata sandi baru dan konfirmasinya tidak sama.',
      );
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail.trim().toLowerCase(),
          code: resetCode.trim(),
          password: resetPassword,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
      };
      if (!response.ok) {
        setErrorMessage(
          resolveApiErrorMessage(
            data,
            locale,
            isEn
              ? 'The reset code is incorrect or has expired. Request a new code.'
              : 'Kode reset salah atau sudah kedaluwarsa. Minta kode baru.',
          ),
        );
        return;
      }
      setResetCode('');
      setResetPassword('');
      setResetPasswordConfirm('');
      setForgotDevCode(null);
      setForgotStep('request');
      setLoginEmail(forgotEmail.trim().toLowerCase());
      switchMode('login');
      setSuccessMessage(
        isEn
          ? 'Password reset successful. Sign in with your new password. Other sessions have been signed out.'
          : 'Kata sandi berhasil diganti. Masuk dengan kata sandi baru Anda. Sesi lain sudah dikeluarkan.',
      );
    } catch {
      setErrorMessage(
        isEn
          ? 'Network error while resetting your password.'
          : 'Gangguan jaringan saat reset kata sandi.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const otpJoined = otpDigits.join('');
  const headerTitle = otpState
    ? otpState.purpose === 'register' || otpState.emailVerified === false
      ? isEn
        ? 'Verify your email'
        : 'Verifikasi email Anda'
      : isEn
        ? 'Extra security check (2FA)'
        : 'Pemeriksaan keamanan ekstra (2FA)'
    : isForgot
      ? isEn
        ? 'Forgot your password?'
        : 'Lupa kata sandi?'
      : isLogin
        ? isEn
          ? 'Sign in to Komplain Jabar'
          : 'Masuk ke Komplain Jabar'
        : isEn
          ? 'Create Citizen Account'
          : 'Daftar Akun Warga';

  const headerSubtitle = otpState
    ? otpState.purpose === 'register' || otpState.emailVerified === false
      ? isEn
        ? `Enter the 6-digit code sent to ${otpState.email}. This one-time step proves the email is yours.`
        : `Masukkan kode 6 digit yang dikirim ke ${otpState.email}. Langkah satu kali ini membuktikan email tersebut milik Anda.`
      : isEn
        ? `Your password was correct. Enter the 6-digit code sent to ${otpState.email} to finish signing in.`
        : `Kata sandi Anda benar. Masukkan kode 6 digit yang dikirim ke ${otpState.email} untuk menyelesaikan proses masuk.`
    : isForgot
      ? forgotStep === 'done'
        ? isEn
          ? 'Your password has been reset.'
          : 'Kata sandi Anda sudah diganti.'
        : isEn
          ? 'We will email a 6-digit code to set a new password.'
          : 'Kami kirim kode 6 digit ke email untuk membuat kata sandi baru.'
      : isLogin
        ? isEn
          ? 'Endorse reports, join the discussion, track facilities.'
          : 'Kuatkan laporan, berdiskusi, pantau fasilitas publik.'
        : isEn
          ? 'Report and track West Java public facilities.'
          : 'Laporkan dan pantau fasilitas publik Jawa Barat.';

  const forgotPanel = (
    <div className={styles.form}>
      <button type="button" className={styles.backLinkBtn} onClick={() => switchMode('login')}>
        <span aria-hidden="true">←</span>
        <span>{isEn ? 'Back to sign in' : 'Kembali masuk'}</span>
      </button>

      {errorMessage ? (
        <div className={styles.errorAlert} role="alert" aria-live="polite">
          {errorMessage}
        </div>
      ) : null}

      {forgotStep === 'done' ? (
        <>
          <div className={styles.devOtpBox} role="status" aria-live="polite">
            <span className={styles.devOtpText}>
              {isEn
                ? 'Password reset successful. Sign in with your new password. Other sessions have been signed out.'
                : 'Kata sandi berhasil diganti. Masuk dengan kata sandi baru Anda. Sesi lain sudah dikeluarkan.'}
            </span>
          </div>
          <button
            type="button"
            className={styles.submitBtn}
            onClick={() => {
              setLoginEmail(forgotEmail);
              setForgotStep('request');
              switchMode('login');
            }}
          >
            {isEn ? 'Sign in now' : 'Masuk sekarang'}
          </button>
        </>
      ) : forgotStep === 'request' ? (
        <form className={styles.form} onSubmit={handleForgotSubmit} noValidate>
          <EmailDomainField
            id="forgot-email"
            label="Email"
            value={forgotEmail}
            onChange={setForgotEmail}
            isEn={isEn}
          />
          <p className={styles.fieldHint}>
            {isEn
              ? 'If this email has a website account, a reset code will be sent. Accounts created with Google sign in via Google instead.'
              : 'Jika email ini punya akun website, kode reset akan dikirim. Akun yang dibuat lewat Google masuk lewat Google.'}
          </p>
          <button type="submit" className={styles.submitBtn} disabled={submitting}>
            {submitting
              ? isEn
                ? 'Sending code...'
                : 'Mengirim kode...'
              : isEn
                ? 'Email me a reset code'
                : 'Kirim kode reset'}
          </button>
        </form>
      ) : (
        <form className={styles.form} onSubmit={handleResetSubmit} noValidate>
          <div className={styles.devOtpBox} role="status" aria-live="polite">
            <span className={styles.devOtpText}>
              {forgotDevCode
                ? isEn
                  ? `Sandbox reset code: ${forgotDevCode}`
                  : `Kode reset sandbox: ${forgotDevCode}`
                : isEn
                  ? `If ${forgotEmail} has a website account, a 6-digit code is on its way (valid 15 minutes, check Spam too). Google accounts sign in via Google.`
                  : `Jika ${forgotEmail} punya akun website, kode 6 digit sedang dikirim (berlaku 15 menit, cek Spam juga). Akun Google masuk lewat Google.`}
            </span>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="reset-code" className={styles.label}>
              {isEn ? 'Reset code' : 'Kode reset'}
            </label>
            <input
              id="reset-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={6}
              className={`${styles.input} mono`}
              placeholder="123456"
              value={resetCode}
              onChange={(event) => setResetCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              aria-describedby="reset-code-status"
              aria-invalid={resetCodeState === 'invalid' || undefined}
            />
            <FieldStatus id="reset-code-status" state={resetCodeState}>
              {resetCodeState === 'valid'
                ? isEn
                  ? '6 digits entered. We will check the code when you submit.'
                  : '6 digit terisi. Kode diperiksa saat Anda mengirim.'
                : resetCode
                  ? isEn
                    ? `${resetCode.length}/6 digits — keep typing.`
                    : `${resetCode.length}/6 digit — lanjutkan.`
                  : isEn
                    ? 'Enter the 6-digit code from your email.'
                    : 'Masukkan kode 6 digit dari email.'}
            </FieldStatus>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="reset-password" className={styles.label}>
              {isEn ? 'New password' : 'Kata sandi baru'}
            </label>
            <div className={styles.passwordWrap}>
              <input
                id="reset-password"
                type={showResetPw ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                className={`${styles.input} ${styles.passwordInput}`}
                placeholder={isEn ? 'Create a new password' : 'Buat kata sandi baru'}
                value={resetPassword}
                onChange={(event) => setResetPassword(event.target.value)}
              />
              <button
                type="button"
                className={styles.togglePwBtn}
                onClick={() => setShowResetPw((prev) => !prev)}
                aria-label={
                  showResetPw
                    ? isEn
                      ? 'Hide password'
                      : 'Sembunyikan kata sandi'
                    : isEn
                      ? 'Show password'
                      : 'Tampilkan kata sandi'
                }
              >
                {showResetPw ? t.common.hide : t.common.show}
              </button>
            </div>
            <PasswordStrength password={resetPassword} isEn={isEn} />
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="reset-password-confirm" className={styles.label}>
              {isEn ? 'Confirm new password' : 'Konfirmasi kata sandi baru'}
            </label>
            <input
              id="reset-password-confirm"
              type={showResetPw ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              className={styles.input}
              placeholder={isEn ? 'Repeat the new password' : 'Ulangi kata sandi baru'}
              value={resetPasswordConfirm}
              onChange={(event) => setResetPasswordConfirm(event.target.value)}
              aria-describedby="reset-confirm-status"
              aria-invalid={resetConfirmState === 'invalid' || undefined}
            />
            <FieldStatus id="reset-confirm-status" state={resetConfirmState}>
              {resetConfirmState === 'valid'
                ? isEn
                  ? 'Passwords match.'
                  : 'Kata sandi sama.'
                : resetConfirmState === 'invalid'
                  ? isEn
                    ? 'Passwords do not match yet.'
                    : 'Kata sandi belum sama.'
                  : isEn
                    ? 'Repeat the new password to check for typos.'
                    : 'Ulangi kata sandi baru untuk memeriksa salah ketik.'}
            </FieldStatus>
          </div>

          <button type="submit" className={styles.submitBtn} disabled={submitting}>
            {submitting
              ? isEn
                ? 'Resetting...'
                : 'Mengganti...'
              : isEn
                ? 'Reset password'
                : 'Ganti kata sandi'}
          </button>

          <button
            type="button"
            className={styles.backLinkBtn}
            disabled={submitting || forgotCooldown > 0}
            onClick={() => {
              setForgotStep('request');
              setResetCode('');
              setErrorMessage(null);
            }}
          >
            {forgotCooldown > 0
              ? isEn
                ? `Request a new code in ${forgotCooldown}s`
                : `Minta kode baru dalam ${forgotCooldown} detik`
              : isEn
                ? 'Code expired? Request a new one'
                : 'Kode kedaluwarsa? Minta kode baru'}
          </button>
        </form>
      )}
    </div>
  );

  return (
    <div className={styles.standaloneViewport}>
      <header className={styles.standaloneTopBar}>
        <Link href="/" className={styles.backHomeLink}>
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M19 12H5" />
            <path d="m12 19-7-7 7-7" />
          </svg>
          <span>{isEn ? 'Back to Feed' : 'Kembali ke Beranda'}</span>
        </Link>

        <div className={styles.standaloneControls}>
          <button
            type="button"
            className={styles.miniControlBtn}
            onClick={() => setLocale(isEn ? 'id' : 'en')}
            aria-label={t.settings.languageLabel}
          >
            <span className="mono">{isEn ? 'EN' : 'ID'}</span>
          </button>
          <button
            type="button"
            className={styles.miniControlBtn}
            onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={t.settings.themeLabel}
          >
            <span>{theme === 'dark' ? t.theme.dark : t.theme.light}</span>
          </button>
        </div>
      </header>

      <main className={styles.pageWrap}>
        <section className={styles.splitCard} aria-labelledby="auth-page-title">
          {/* Form first in DOM (keyboard/screen-reader order); showcase is placed left via grid. */}
          <div className={styles.formCol}>
            <header className={styles.cardHeader}>
              <span className={styles.mobileBrandMark}>
                <BrandLogo size={34} />
              </span>
              <h1 id="auth-page-title" className={styles.title}>
                {headerTitle}
              </h1>
              <p className={styles.subtitle}>{headerSubtitle}</p>
            </header>

            {activeUser && !otpState ? (
              <div className={styles.activeSessionBanner}>
                <span>
                  {isEn ? 'Currently active:' : 'Sedang masuk:'}{' '}
                  <strong>{activeUser.displayName}</strong>{' '}
                  <span className="mono">(u/{activeUser.username})</span>
                </span>
                <span className={styles.activeSessionActions}>
                  <Link href="/" className={styles.activeSessionLink}>
                    {isEn ? 'Go to feed' : 'Ke Beranda'}
                  </Link>
                  <button
                    type="button"
                    className={styles.activeSessionSignOut}
                    onClick={() => {
                      void signOutEverywhere();
                      pushToast(t.common.signedOut);
                    }}
                  >
                    {isEn ? 'Sign out' : 'Keluar'}
                  </button>
                </span>
              </div>
            ) : null}

            {!otpState ? (
              isForgot ? (
                forgotPanel
              ) : (
                <>
                  <nav
                    className={styles.modeTabs}
                    aria-label={isEn ? 'Authentication mode' : 'Pilihan autentikasi'}
                  >
                    <Link
                      href="/masuk"
                      className={`${styles.modeTab} ${isLogin ? styles.modeTabActive : ''}`}
                      aria-current={isLogin ? 'page' : undefined}
                      onClick={(event) => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                          return;
                        event.preventDefault();
                        switchMode('login');
                      }}
                    >
                      {isEn ? 'Sign in' : 'Masuk'}
                    </Link>
                    <Link
                      href="/daftar"
                      className={`${styles.modeTab} ${!isLogin ? styles.modeTabActive : ''}`}
                      aria-current={!isLogin ? 'page' : undefined}
                      onClick={(event) => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                          return;
                        event.preventDefault();
                        switchMode('register');
                      }}
                    >
                      {isEn ? 'Sign up' : 'Daftar'}
                    </Link>
                  </nav>

                  <button
                    type="button"
                    className={styles.googleBtn}
                    disabled={googleLoading || submitting}
                    onClick={handleGoogleButtonClick}
                    aria-expanded={googlePanelOpen}
                  >
                    <GoogleMark />
                    <span>
                      {googleLoading
                        ? isEn
                          ? 'Connecting Google...'
                          : 'Menghubungkan Google...'
                        : isEn
                          ? 'Continue with Google'
                          : 'Lanjutkan dengan Google'}
                    </span>
                  </button>

                  {googlePanelOpen ? (
                    <form
                      className={styles.googleSandboxPanel}
                      onSubmit={handleGoogleSandboxSubmit}
                      noValidate
                    >
                      <div className={styles.sandboxHead}>
                        <div>
                          <h2 className={styles.sandboxTitle}>
                            {isEn ? 'Google Account Verification' : 'Verifikasi Akun Google'}
                          </h2>
                          <p className={styles.sandboxDesc}>
                            {isEn
                              ? 'Local sandbox mode is active (OAuth redirect not configured). Enter your Google email and name to continue.'
                              : 'Mode lokal aktif. Masukkan email Google & nama tampilan untuk masuk.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          className={styles.sandboxCloseBtn}
                          onClick={() => setGooglePanelOpen(false)}
                        >
                          {t.common.close}
                        </button>
                      </div>

                      <EmailDomainField
                        id="google-email"
                        label={isEn ? 'Google Email' : 'Email Google'}
                        value={googleEmail}
                        onChange={setGoogleEmail}
                        isEn={isEn}
                      />

                      <div className={styles.fieldGroup}>
                        <label htmlFor="google-name" className={styles.label}>
                          {isEn ? 'Display Name' : 'Nama Tampilan'}
                        </label>
                        <input
                          id="google-name"
                          type="text"
                          required
                          autoComplete="name"
                          className={styles.input}
                          placeholder={isEn ? 'e.g. Raka Pratama' : 'Contoh: Raka Pratama'}
                          value={googleDisplayName}
                          onChange={(event) => setGoogleDisplayName(event.target.value)}
                        />
                      </div>

                      <div className={styles.fieldGroup}>
                        <label htmlFor="google-region" className={styles.label}>
                          {isEn ? 'Regency / City' : 'Kabupaten / Kota'}
                        </label>
                        <select
                          id="google-region"
                          className={styles.select}
                          value={googleRegionSlug}
                          onChange={(event) => setGoogleRegionSlug(event.target.value)}
                        >
                          {WEST_JAVA_REGIONS.map((region) => (
                            <option key={region.slug} value={region.slug}>
                              {region.displayName}
                            </option>
                          ))}
                        </select>
                      </div>

                      <label className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          className={styles.checkboxInput}
                          checked={googleTermsAccepted}
                          onChange={(event) => setGoogleTermsAccepted(event.target.checked)}
                        />
                        <span>
                          {isEn ? 'I agree to the ' : 'Saya menyetujui '}
                          <button
                            type="button"
                            className={styles.inlineLinkBtn}
                            onClick={() => setLegalModalDoc('terms')}
                          >
                            {t.common.termsAndConditions}
                          </button>
                          {isEn ? ' and ' : ' serta '}
                          <button
                            type="button"
                            className={styles.inlineLinkBtn}
                            onClick={() => setLegalModalDoc('privacy')}
                          >
                            {t.common.privacyPolicy}
                          </button>
                          .
                        </span>
                      </label>

                      <button
                        type="submit"
                        className={styles.submitBtn}
                        disabled={submitting || !googleTermsAccepted}
                      >
                        {submitting
                          ? isEn
                            ? 'Verifying...'
                            : 'Memverifikasi...'
                          : isEn
                            ? 'Verify & Continue with Google'
                            : 'Verifikasi & Lanjutkan'}
                      </button>
                    </form>
                  ) : null}

                  <div className={styles.dividerRow}>
                    <span className={styles.dividerLine} />
                    <span className={styles.dividerText}>
                      {isEn ? 'or with website account' : 'atau dengan akun website'}
                    </span>
                    <span className={styles.dividerLine} />
                  </div>

                  {successMessage ? (
                    <div className={styles.successAlert} role="status" aria-live="polite">
                      {successMessage}
                    </div>
                  ) : null}

                  {errorMessage ? (
                    <div className={styles.errorAlert} role="alert" aria-live="polite">
                      {errorMessage}
                    </div>
                  ) : null}

                  {isLogin ? (
                    <form className={styles.form} onSubmit={handleLoginSubmit} noValidate>
                      <EmailDomainField
                        id="login-email"
                        label={'Email'}
                        value={loginEmail}
                        onChange={setLoginEmail}
                        isEn={isEn}
                      />

                      <div className={styles.fieldGroup}>
                        <label htmlFor="login-password" className={styles.label}>
                          {isEn ? 'Password' : 'Kata Sandi'}
                        </label>
                        <div className={styles.passwordWrap}>
                          <input
                            id="login-password"
                            type={showLoginPw ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            className={`${styles.input} ${styles.passwordInput}`}
                            placeholder={isEn ? 'Your password' : 'Kata sandi Anda'}
                            value={loginPassword}
                            onChange={(event) => setLoginPassword(event.target.value)}
                          />
                          <button
                            type="button"
                            className={styles.togglePwBtn}
                            onClick={() => setShowLoginPw((prev) => !prev)}
                            aria-label={
                              showLoginPw
                                ? isEn
                                  ? 'Hide password'
                                  : 'Sembunyikan kata sandi'
                                : isEn
                                  ? 'Show password'
                                  : 'Tampilkan kata sandi'
                            }
                          >
                            {showLoginPw ? t.common.hide : t.common.show}
                          </button>
                        </div>
                      </div>

                      <div className={styles.twoFactorBox}>
                        <label className={styles.checkboxRow}>
                          <input
                            type="checkbox"
                            className={styles.checkboxInput}
                            checked={requireOtp2fa}
                            onChange={(event) => setRequireOtp2fa(event.target.checked)}
                            aria-describedby="login-2fa-help"
                          />
                          <span>
                            <strong>
                              {isEn
                                ? 'Extra security (2FA) for this sign-in'
                                : 'Keamanan ekstra (2FA) untuk masuk kali ini'}
                            </strong>
                          </span>
                        </label>
                        <p id="login-2fa-help" className={styles.twoFactorHelp} aria-live="polite">
                          {requireOtp2fa
                            ? isEn
                              ? `On: after your password is correct, we email a 6-digit code to ${loginEmailFormat.state === 'valid' ? loginEmail.trim().toLowerCase() : 'your account email'}. You finish signing in only after entering it.`
                              : `Aktif: setelah kata sandi benar, kode 6 digit dikirim ke ${loginEmailFormat.state === 'valid' ? loginEmail.trim().toLowerCase() : 'email akun Anda'}. Anda baru selesai masuk setelah memasukkan kode itu.`
                            : isEn
                              ? 'Off: a correct password signs you in directly. If your email is not verified yet, we still send a one-time verification code.'
                              : 'Nonaktif: kata sandi yang benar langsung membuat Anda masuk. Jika email belum terverifikasi, kami tetap mengirim kode verifikasi satu kali.'}
                        </p>
                      </div>

                      <div className={styles.forgotRow}>
                        <button
                          type="button"
                          className={styles.forgotLinkBtn}
                          onClick={() => {
                            setSuccessMessage(null);
                            setForgotEmail(loginEmail);
                            setForgotStep('request');
                            switchMode('forgot');
                          }}
                        >
                          {isEn ? 'Forgot your password?' : 'Lupa kata sandi?'}
                        </button>
                      </div>

                      <button type="submit" className={styles.submitBtn} disabled={submitting}>
                        {submitting
                          ? isEn
                            ? 'Signing in...'
                            : 'Memproses...'
                          : isEn
                            ? 'Sign in'
                            : 'Masuk'}
                      </button>
                    </form>
                  ) : (
                    <form className={styles.form} onSubmit={handleRegisterSubmit} noValidate>
                      <div className={styles.twoColFields}>
                        <div className={styles.fieldGroup}>
                          <label htmlFor="reg-display-name" className={styles.label}>
                            {isEn ? 'Full Name' : 'Nama Lengkap'}
                          </label>
                          <input
                            id="reg-display-name"
                            type="text"
                            required
                            minLength={3}
                            maxLength={60}
                            autoComplete="name"
                            className={styles.input}
                            placeholder={isEn ? 'e.g. Raka Pratama' : 'Contoh: Raka Pratama'}
                            value={displayName}
                            onChange={(event) => setDisplayName(event.target.value)}
                            onBlur={() => setDisplayNameBlurred(true)}
                            aria-describedby="reg-display-name-status"
                            aria-invalid={
                              (displayNameBlurred && displayName.trim().length < 3) || undefined
                            }
                          />
                          {displayNameBlurred || displayName.trim().length >= 3 ? (
                            <FieldStatus
                              id="reg-display-name-status"
                              state={displayName.trim().length >= 3 ? 'valid' : 'invalid'}
                            >
                              {displayName.trim().length >= 3
                                ? isEn
                                  ? 'Name looks good.'
                                  : 'Nama sudah cukup.'
                                : isEn
                                  ? 'Use at least 3 characters.'
                                  : 'Minimal 3 karakter.'}
                            </FieldStatus>
                          ) : null}
                        </div>

                        <div className={styles.fieldGroup}>
                          <div className={styles.labelRow}>
                            <label htmlFor="reg-username" className={styles.label}>
                              Username
                            </label>
                            <span className={styles.fieldHint}>
                              {isEn ? '3–24 a-z/0-9' : '3–24 huruf/angka'}
                            </span>
                          </div>
                          <input
                            id="reg-username"
                            type="text"
                            required
                            minLength={3}
                            maxLength={24}
                            autoComplete="username"
                            className={`${styles.input} mono`}
                            placeholder="raka.bandung"
                            value={username}
                            onChange={(event) =>
                              setUsername(event.target.value.toLowerCase().replace(/\s/g, ''))
                            }
                            onBlur={() => setUsernameBlurred(true)}
                            aria-describedby="reg-username-status"
                            aria-invalid={
                              (usernameBlurred && usernameState === 'invalid') || undefined
                            }
                          />
                          {username ? (
                            <FieldStatus
                              id="reg-username-status"
                              state={
                                usernameState === 'valid'
                                  ? 'valid'
                                  : usernameBlurred
                                    ? 'invalid'
                                    : 'neutral'
                              }
                            >
                              {usernameState === 'valid'
                                ? isEn
                                  ? `Format is valid: u/${debouncedUsername}. Availability is confirmed when you submit.`
                                  : `Format valid: u/${debouncedUsername}. Ketersediaan dipastikan saat daftar dikirim.`
                                : isEn
                                  ? 'Use 3–24 lowercase letters, numbers, dots, underscores, or hyphens.'
                                  : 'Gunakan 3–24 huruf kecil, angka, titik, garis bawah, atau strip.'}
                            </FieldStatus>
                          ) : null}
                        </div>
                      </div>

                      <div className={`${styles.twoColFields} ${styles.emailRegionFields}`}>
                        <EmailDomainField
                          id="reg-email"
                          label={'Email'}
                          value={registerEmail}
                          onChange={setRegisterEmail}
                          isEn={isEn}
                        />

                        <div className={styles.fieldGroup}>
                          <label htmlFor="reg-region" className={styles.label}>
                            {isEn ? 'Regency / City' : 'Kabupaten / Kota'}
                          </label>
                          <select
                            id="reg-region"
                            className={styles.select}
                            value={regionSlug}
                            onChange={(event) => setRegionSlug(event.target.value)}
                          >
                            {WEST_JAVA_REGIONS.map((region) => (
                              <option key={region.slug} value={region.slug}>
                                {region.displayName}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className={styles.fieldGroup}>
                        <label htmlFor="reg-password" className={styles.label}>
                          {isEn ? 'Password' : 'Kata Sandi'}
                        </label>
                        <div className={styles.passwordWrap}>
                          <input
                            id="reg-password"
                            type={showRegisterPw ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            className={`${styles.input} ${styles.passwordInput}`}
                            placeholder={isEn ? 'Create a password' : 'Buat kata sandi'}
                            value={registerPassword}
                            onChange={(event) => setRegisterPassword(event.target.value)}
                          />
                          <button
                            type="button"
                            className={styles.togglePwBtn}
                            onClick={() => setShowRegisterPw((prev) => !prev)}
                            aria-label={
                              showRegisterPw
                                ? isEn
                                  ? 'Hide password'
                                  : 'Sembunyikan kata sandi'
                                : isEn
                                  ? 'Show password'
                                  : 'Tampilkan kata sandi'
                            }
                          >
                            {showRegisterPw ? t.common.hide : t.common.show}
                          </button>
                        </div>

                        <PasswordStrength password={registerPassword} isEn={isEn} />
                      </div>

                      <div className={styles.fieldGroup}>
                        <label htmlFor="reg-password-confirm" className={styles.label}>
                          {isEn ? 'Confirm password' : 'Konfirmasi kata sandi'}
                        </label>
                        <input
                          id="reg-password-confirm"
                          type={showRegisterPw ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          className={styles.input}
                          placeholder={isEn ? 'Repeat your password' : 'Ulangi kata sandi'}
                          value={registerPasswordConfirm}
                          onChange={(event) => setRegisterPasswordConfirm(event.target.value)}
                          aria-describedby="reg-confirm-status"
                          aria-invalid={registerConfirmState === 'invalid' || undefined}
                        />
                        <FieldStatus id="reg-confirm-status" state={registerConfirmState}>
                          {registerConfirmState === 'valid'
                            ? isEn
                              ? 'Passwords match.'
                              : 'Kata sandi sama.'
                            : registerConfirmState === 'invalid'
                              ? isEn
                                ? 'Passwords do not match yet.'
                                : 'Kata sandi belum sama.'
                              : isEn
                                ? 'Repeat your password to check for typos.'
                                : 'Ulangi kata sandi untuk memeriksa salah ketik.'}
                        </FieldStatus>
                      </div>

                      <div className={styles.twoFactorBox} role="note">
                        <strong className={styles.twoFactorTitle}>
                          {isEn
                            ? 'Email verification, then optional 2FA'
                            : 'Verifikasi email, lalu 2FA opsional'}
                        </strong>
                        <p className={styles.twoFactorHelp}>
                          {isEn
                            ? 'Signing up always sends a 6-digit code to your email once, to prove the address is yours. That is email verification, not 2FA. Later, on the sign-in form, you can turn on extra security (2FA) whenever you want a fresh code after your password.'
                            : 'Daftar selalu mengirim kode 6 digit ke email Anda satu kali untuk membuktikan alamat itu milik Anda. Itu verifikasi email, bukan 2FA. Nanti di form masuk, Anda bisa menyalakan keamanan ekstra (2FA) kapan pun ingin kode baru setelah kata sandi.'}
                        </p>
                      </div>

                      <label className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          className={styles.checkboxInput}
                          checked={termsAccepted}
                          onChange={(event) => setTermsAccepted(event.target.checked)}
                        />
                        <span>
                          {isEn
                            ? 'I have read and agree to the '
                            : 'Saya telah membaca dan menyetujui '}
                          <button
                            type="button"
                            className={styles.inlineLinkBtn}
                            onClick={() => setLegalModalDoc('terms')}
                          >
                            {t.common.termsAndConditions}
                          </button>
                          {isEn ? ' and ' : ' serta '}
                          <button
                            type="button"
                            className={styles.inlineLinkBtn}
                            onClick={() => setLegalModalDoc('privacy')}
                          >
                            {t.common.privacyPolicy}
                          </button>
                          .
                        </span>
                      </label>

                      <button
                        type="submit"
                        className={styles.submitBtn}
                        disabled={submitting || !termsAccepted}
                      >
                        {submitting
                          ? isEn
                            ? 'Creating account...'
                            : 'Mendaftarkan...'
                          : isEn
                            ? 'Create account & email verification code'
                            : 'Daftar & kirim kode verifikasi email'}
                      </button>
                    </form>
                  )}
                </>
              )
            ) : (
              <form className={styles.otpPanel} onSubmit={handleVerifyOtpSubmit} noValidate>
                <div className={styles.otpHeaderRow}>
                  <button
                    type="button"
                    className={styles.backLinkBtn}
                    onClick={() => {
                      setOtpState(null);
                      setErrorMessage(null);
                    }}
                  >
                    <span aria-hidden="true">←</span>
                    <span>{isEn ? 'Change email' : 'Ubah email'}</span>
                  </button>
                  <span className={`${styles.otpEmailPill} mono`} title={otpState.email}>
                    {otpState.email}
                  </span>
                </div>

                {otpState.devOtpCode ? (
                  <div className={styles.devOtpBox} role="status" aria-live="polite">
                    <span className={styles.devOtpText}>
                      {otpState.sandboxReason === 'resend_testing_sender_limit'
                        ? isEn
                          ? 'Free email testing sender (onboarding@resend.dev) can only deliver directly to the project owner email. Use your OTP code: '
                          : 'Pengirim email gratis Resend (onboarding@resend.dev) hanya mengirim langsung ke email pemilik. Gunakan kode OTP Anda: '
                        : isEn
                          ? 'Sandbox OTP verification code: '
                          : 'Kode verifikasi OTP instan Anda: '}
                      <strong className={`${styles.devOtpCode} mono`}>{otpState.devOtpCode}</strong>
                    </span>
                    <button
                      type="button"
                      className={styles.autoFillBtn}
                      onClick={handleAutoFillDevOtp}
                    >
                      {isEn ? 'Auto-fill' : 'Isi Otomatis'}
                    </button>
                  </div>
                ) : (
                  <div className={styles.devOtpBox} role="status" aria-live="polite">
                    <span className={styles.devOtpText}>
                      {otpState.purpose === 'register' || otpState.emailVerified === false
                        ? isEn
                          ? 'Check your inbox (and Spam). This code verifies your email once; it is not a password.'
                          : 'Cek kotak masuk (dan Spam). Kode ini memverifikasi email Anda satu kali; ini bukan kata sandi.'
                        : isEn
                          ? 'Check your inbox (and Spam). This 2FA code is only for this sign-in.'
                          : 'Cek kotak masuk (dan Spam). Kode 2FA ini hanya untuk proses masuk kali ini.'}
                    </span>
                  </div>
                )}

                {errorMessage ? (
                  <div className={styles.errorAlert} role="alert" aria-live="polite">
                    {errorMessage}
                  </div>
                ) : null}

                <div
                  className={styles.otpInputsRow}
                  role="group"
                  aria-label={isEn ? '6-digit OTP code' : 'Kode OTP 6 digit'}
                >
                  {Array.from({ length: OTP_LENGTH }, (_, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpInputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={idx === 0 ? 6 : 1}
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      className={styles.otpBox}
                      aria-label={`${isEn ? 'OTP digit' : 'Digit OTP'} ${idx + 1}`}
                      value={otpDigits[idx] ?? ''}
                      onChange={(event) => handleOtpInputChange(idx, event.target.value)}
                      onKeyDown={(event) => handleOtpKeyDown(idx, event)}
                      onPaste={(event) => handleOtpPaste(idx, event)}
                    />
                  ))}
                </div>

                <FieldStatus id="otp-code-status" state={getOtpCodeState(otpJoined)}>
                  {otpJoined.length === OTP_LENGTH
                    ? isEn
                      ? '6 digits entered. We will check the code when you submit.'
                      : '6 digit terisi. Kode diperiksa saat Anda mengirim.'
                    : isEn
                      ? `${otpJoined.length}/6 digits entered.`
                      : `${otpJoined.length}/6 digit terisi.`}
                </FieldStatus>

                <div className={styles.otpResendRow}>
                  <span>{isEn ? "Didn't receive the code?" : 'Belum menerima kode?'}</span>
                  <button
                    type="button"
                    className={styles.resendBtn}
                    disabled={resendCooldown > 0 || resendingOtp}
                    onClick={handleResendOtp}
                  >
                    {resendingOtp
                      ? isEn
                        ? 'Sending...'
                        : 'Mengirim...'
                      : resendCooldown > 0
                        ? isEn
                          ? `Resend (${resendCooldown}s)`
                          : `Kirim ulang (${resendCooldown}d)`
                        : isEn
                          ? 'Resend OTP'
                          : 'Kirim Ulang OTP'}
                  </button>
                </div>

                <button
                  type="submit"
                  className={styles.submitBtn}
                  disabled={submitting || otpJoined.length !== OTP_LENGTH}
                >
                  {submitting
                    ? isEn
                      ? 'Verifying...'
                      : 'Memverifikasi...'
                    : isEn
                      ? otpState.purpose === 'register'
                        ? 'Verify email & sign in'
                        : 'Verify code & sign in'
                      : otpState.purpose === 'register'
                        ? 'Verifikasi email & masuk'
                        : 'Verifikasi kode & masuk'}
                </button>
              </form>
            )}
          </div>

          {/* Brand showcase: how it works, with the West Java map as a supporting band. */}
          <aside className={styles.mapCol}>
            <div className={styles.showcaseTop}>
              <div className={styles.showcaseBrand}>
                <BrandLogo size={36} />
                <span className={styles.showcaseBrandText}>
                  <span className={styles.showcaseAppName}>Komplain Jabar</span>
                  <span className={styles.showcaseScope}>
                    {isEn ? 'West Java public facilities' : 'Fasilitas publik Jawa Barat'}
                  </span>
                </span>
              </div>
              <h2 className={styles.showcaseTitle}>
                {isEn
                  ? 'Broken facility? Report it, track it until fixed.'
                  : 'Fasilitas rusak? Laporkan, pantau sampai beres.'}
              </h2>
              <ol className={styles.featureList}>
                <li className={styles.featureItem}>
                  <span className={styles.featureIcon} aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      width="17"
                      height="17"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Z" />
                      <circle cx="12" cy="10" r="2.6" />
                    </svg>
                  </span>
                  <span className={styles.featureText}>
                    <strong>
                      {isEn ? 'Report a facility problem' : 'Laporkan masalah fasilitas'}
                    </strong>
                    <span>
                      {isEn
                        ? 'Add a photo so the damage is clear.'
                        : 'Sertakan foto agar kerusakan terlihat jelas.'}
                    </span>
                  </span>
                </li>
                <li className={styles.featureItem}>
                  <span className={styles.featureIcon} aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      width="17"
                      height="17"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M22 21v-2a4 4 0 0 0-3-3.9" />
                      <path d="M16 3.1a4 4 0 0 1 0 7.8" />
                    </svg>
                  </span>
                  <span className={styles.featureText}>
                    <strong>
                      {isEn ? 'Neighbors endorse & discuss' : 'Warga lain menguatkan & berdiskusi'}
                    </strong>
                    <span>
                      {isEn
                        ? 'Support from residents sets the priority.'
                        : 'Dukungan warga menentukan prioritasnya.'}
                    </span>
                  </span>
                </li>
                <li className={styles.featureItem}>
                  <span className={styles.featureIcon} aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      width="17"
                      height="17"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                      <path d="M10.3 21a2 2 0 0 0 3.4 0" />
                    </svg>
                  </span>
                  <span className={styles.featureText}>
                    <strong>
                      {isEn ? 'Track status & get notified' : 'Pantau status + notifikasi wilayah'}
                    </strong>
                    <span>
                      {isEn
                        ? 'Follow a regency/city and hear about updates.'
                        : 'Ikuti kabupaten/kota, terima kabar perkembangannya.'}
                    </span>
                  </span>
                </li>
              </ol>
            </div>
            <figure className={styles.mapBand}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/jabar-auth-map.webp"
                alt={
                  isEn
                    ? 'Topographic map of West Java province'
                    : 'Peta topografi Provinsi Jawa Barat'
                }
                className={styles.mapImage}
                loading="eager"
                decoding="async"
              />
              <figcaption className={styles.mapCaption}>
                {isEn ? '27 regencies & cities of West Java' : '27 kabupaten/kota Jawa Barat'}
              </figcaption>
            </figure>
          </aside>
        </section>

        <footer className={styles.legalFooter}>
          <div className={styles.legalLinksRow}>
            <button
              type="button"
              className={styles.legalFooterLinkBtn}
              onClick={() => setLegalModalDoc('terms')}
            >
              {t.common.termsAndConditions}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              className={styles.legalFooterLinkBtn}
              onClick={() => setLegalModalDoc('privacy')}
            >
              {t.common.privacyPolicy}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              className={styles.legalFooterLinkBtn}
              onClick={() => setLegalModalDoc('rules')}
            >
              {t.common.communityRules}
            </button>
          </div>
          <span className={styles.legalCopyright}>
            {isEn
              ? '© 2026 Komplain Jabar · All rights reserved.'
              : '© 2026 Komplain Jabar · Semua hak dilindungi.'}
          </span>
        </footer>
      </main>

      {legalModalDoc ? (
        <div
          className={styles.legalModalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label={
            legalModalDoc === 'terms'
              ? t.common.termsAndConditions
              : legalModalDoc === 'privacy'
                ? t.common.privacyPolicy
                : t.common.communityRules
          }
          onClick={(event) => {
            if (event.target === event.currentTarget) setLegalModalDoc(null);
          }}
        >
          <div className={styles.legalModalCard}>
            <div className={styles.legalModalTopBar}>
              <div className={styles.legalModalTabs}>
                <button
                  type="button"
                  className={`${styles.legalModalTab} ${
                    legalModalDoc === 'terms' ? styles.legalModalTabActive : ''
                  }`}
                  onClick={() => setLegalModalDoc('terms')}
                >
                  {isEn ? 'Terms' : 'Syarat'}
                </button>
                <button
                  type="button"
                  className={`${styles.legalModalTab} ${
                    legalModalDoc === 'privacy' ? styles.legalModalTabActive : ''
                  }`}
                  onClick={() => setLegalModalDoc('privacy')}
                >
                  {isEn ? 'Privacy' : 'Privasi'}
                </button>
                <button
                  type="button"
                  className={`${styles.legalModalTab} ${
                    legalModalDoc === 'rules' ? styles.legalModalTabActive : ''
                  }`}
                  onClick={() => setLegalModalDoc('rules')}
                >
                  {isEn ? 'Rules' : 'Aturan'}
                </button>
              </div>
              <button
                type="button"
                className={styles.legalModalCloseBtn}
                onClick={() => setLegalModalDoc(null)}
                aria-label={isEn ? 'Close document' : 'Tutup dokumen'}
              >
                ×
              </button>
            </div>

            <div className={styles.legalModalBody}>
              {legalModalDoc === 'terms' ? (
                <TermsPageView />
              ) : legalModalDoc === 'privacy' ? (
                <PrivacyPageView />
              ) : (
                <RulesPageView />
              )}
            </div>

            <div className={styles.legalModalFooter}>
              <button
                type="button"
                className={styles.legalModalSecondaryBtn}
                onClick={() => setLegalModalDoc(null)}
              >
                {t.common.close}
              </button>
              <button
                type="button"
                className={styles.legalModalAcceptBtn}
                onClick={() => {
                  setTermsAccepted(true);
                  setGoogleTermsAccepted(true);
                  setLegalModalDoc(null);
                }}
              >
                {isEn ? 'Agree & Return to Form' : 'Setuju & Kembali ke Form'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
