import os from 'node:os';
import path from 'node:path';

/**
 * Resolves a writable runtime data directory across local dev, Docker/VPS, and read-only serverless (Vercel).
 * On Vercel (`VERCEL=1` / `VERCEL_ENV`), `process.cwd()` is read-only (`/var/task`), so `/tmp` prevents `EROFS`.
 */
export function getLocalDataDir(): string {
  const customDir = process.env.KFJ_DATA_DIR?.trim();
  if (customDir) {
    return path.resolve(customDir);
  }

  const isServerlessReadOnly =
    process.env.VERCEL === '1' ||
    Boolean(process.env.VERCEL_ENV) ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

  if (isServerlessReadOnly) {
    return path.join(os.tmpdir(), 'komplain-jabar-dev');
  }

  return path.resolve(process.cwd(), '.local-dev');
}
