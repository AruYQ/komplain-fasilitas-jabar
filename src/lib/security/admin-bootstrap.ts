export function isAdminBootstrapEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  const raw = process.env.ADMIN_BOOTSTRAP_EMAILS ?? '';
  const allowlist = raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  return allowlist.includes(normalized);
}
