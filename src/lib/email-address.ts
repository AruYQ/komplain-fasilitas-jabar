export const EMAIL_DOMAIN_PRESETS = [
  { id: 'gmail', label: 'Gmail', domain: 'gmail.com' },
  { id: 'outlook', label: 'Outlook', domain: 'outlook.com' },
  { id: 'microsoft', label: 'Microsoft', domain: 'microsoft.com' },
  { id: 'custom', label: 'Organisasi', domain: '' },
] as const;

export type EmailDomainPresetId = (typeof EMAIL_DOMAIN_PRESETS)[number]['id'];

export interface EmailParts {
  localPart: string;
  domain: string;
  presetId: EmailDomainPresetId;
}

const KNOWN_DOMAINS = [
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'live.com',
  'microsoft.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
  'zoho.com',
  'yandex.com',
  'mail.com',
  'gmx.com',
];

const LOCAL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i;
const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function presetForDomain(domain: string): EmailDomainPresetId {
  const clean = domain.trim().toLowerCase().replace(/^@/, '');
  const preset = EMAIL_DOMAIN_PRESETS.find((item) => item.domain === clean);
  return preset ? preset.id : 'custom';
}

/**
 * Parses what the user typed into the local-part field. Typing or pasting a
 * full address replaces the locked suffix with the typed domain instead of
 * producing a doubled suffix such as nama@gmail.com@gmail.com.
 */
export function parseEmailInput(value: string, currentDomain: string): EmailParts {
  const clean = value.trim().toLowerCase();
  const at = clean.indexOf('@');
  if (at === -1) {
    const domain = currentDomain.trim().toLowerCase().replace(/^@/, '');
    return { localPart: clean, domain, presetId: presetForDomain(domain) };
  }
  const localPart = clean.slice(0, at);
  // Everything after the first @ is the typed domain; drop any extra
  // @suffix segments so a doubled suffix collapses to one domain.
  const domain = clean
    .slice(at + 1)
    .split('@')[0]!
    .replace(/\s+/g, '');
  return { localPart, domain, presetId: presetForDomain(domain) };
}

export function composeEmail(parts: Pick<EmailParts, 'localPart' | 'domain'>): string {
  const local = parts.localPart.trim().toLowerCase();
  const domain = parts.domain.trim().toLowerCase().replace(/^@/, '');
  return domain ? `${local}@${domain}` : local;
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      curr[j] = Math.min(
        prev[j]! + 1,
        curr[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = curr;
  }
  return prev[b.length]!;
}

export function suggestEmailDomain(domain: string): string | null {
  const clean = domain.trim().toLowerCase().replace(/^@/, '');
  if (!clean || KNOWN_DOMAINS.includes(clean)) return null;
  const [sld = '', ...tldParts] = clean.split('.');
  const tld = tldParts.join('.');
  for (const known of KNOWN_DOMAINS) {
    const [knownSld = '', ...knownTldParts] = known.split('.');
    const knownTld = knownTldParts.join('.');
    // Same provider name, wrong TLD: gmail.coo, gmail.con, yahoo.co, ...
    if (sld === knownSld && tld !== knownTld) return known;
    // Misspelled provider name with the right TLD: gmial.com, outlok.com
    if (tld === knownTld && sld.length >= 4 && editDistance(sld, knownSld) <= 2) return known;
    // Both slightly off: gmial.coo
    if (sld.length >= 4 && editDistance(clean, known) <= 2) return known;
  }
  return null;
}

export interface EmailValidation {
  valid: boolean;
  email: string;
  error: string | null;
  suggestion: string | null;
}

export function validateEmailAddress(raw: string): EmailValidation {
  const email = raw.trim().toLowerCase();
  const fail = (error: string, suggestion: string | null = null): EmailValidation => ({
    valid: false,
    email,
    error,
    suggestion,
  });
  if (email.length < 5 || email.length > 254) return fail('Format alamat email tidak valid.');
  const parts = email.split('@');
  if (parts.length !== 2) return fail('Format alamat email tidak valid.');
  const [local = '', domain = ''] = parts;
  if (
    !local ||
    local.length > 64 ||
    !LOCAL_RE.test(local) ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..')
  ) {
    return fail('Format alamat email tidak valid.');
  }
  const labels = domain.split('.');
  if (
    labels.length < 2 ||
    domain.length > 253 ||
    labels.some((label) => !LABEL_RE.test(label)) ||
    !/^[a-z]{2,}$/i.test(labels[labels.length - 1] ?? '')
  ) {
    return fail('Format domain email tidak valid.');
  }
  const suggestionDomain = suggestEmailDomain(domain);
  if (suggestionDomain) {
    const suggestion = `${local}@${suggestionDomain}`;
    return fail(
      `Domain email sepertinya salah ketik. Maksud Anda ${suggestion}? Periksa kembali sebelum melanjutkan.`,
      suggestion,
    );
  }
  return { valid: true, email, error: null, suggestion: null };
}

export function isValidEmailAddress(raw: string): boolean {
  return validateEmailAddress(raw).valid;
}
