import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createReport, registerUpload, updateReportStatus } from '@/features/reports/repository';
import type { ActiveSession } from '@/lib/auth-session';
import { legalStatusTargets, statusChangeNeedsReason, STATUS_TRANSITIONS } from '@/lib/constants';

function session(userId: string, role: ActiveSession['role'] = 'user'): ActiveSession {
  return {
    userId,
    username: userId.replace(/[^a-z0-9.]/g, '.'),
    displayName: `Warga ${userId}`,
    role,
    mode: 'website',
  };
}
const MOD = session('mod-status-panel', 'moderator');
const ADMIN = session('admin-status-panel', 'admin');
let counter = 0;
function uniq(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}
async function makeReport() {
  return createReport({
    author: session(uniq('author')),
    title: `Jalan berlubang besar titik ${uniq('uji')}`,
    body: 'Lubang besar membahayakan pengendara motor yang melintas setiap malam hari.',
    regionSlug: 'kota-bekasi',
    categorySlug: 'jalan-trotoar',
  });
}
async function makeProof(ownerId: string) {
  const id = uniq('proof');
  const storagePath = `/api/media/${ownerId}/${id}.webp`;
  const thumbPath = `/api/media/${ownerId}/${id}_thumb.webp`;
  await registerUpload({ ownerId, storagePath, thumbPath, purpose: 'bukti_selesai' });
  return { storagePath, thumbPath };
}

describe('Moderator status panel transitions', () => {
  let tmpDir: string;
  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-mod-status-'));
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
  });
  afterAll(async () => {
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.KFJ_USERS_STORE_PATH;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('UI legal targets mirror the server state machine', () => {
    expect(STATUS_TRANSITIONS.baru).toContain('disembunyikan');
    expect(legalStatusTargets('selesai')).toEqual(['ditangani', 'disembunyikan']);
    expect(legalStatusTargets('disembunyikan', 'terverifikasi')).toEqual(['terverifikasi']);
    expect(statusChangeNeedsReason('baru', 'disembunyikan')).toBe(true);
    expect(statusChangeNeedsReason('disembunyikan', 'baru')).toBe(true);
    expect(statusChangeNeedsReason('selesai', 'ditangani')).toBe(true);
    expect(statusChangeNeedsReason('baru', 'terverifikasi')).toBe(false);
  });

  it('baru -> disembunyikan: short reason rejected with code, valid reason works', async () => {
    const report = await makeReport();
    await expect(
      updateReportStatus({
        reportId: report.id,
        actor: MOD,
        toStatus: 'disembunyikan',
        note: 'spam',
      }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'status_reason_required' });

    const hidden = await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'disembunyikan',
      note: 'jeisjsh',
    });
    expect(hidden.status).toBe('disembunyikan');
    expect(hidden.statusBeforeHide).toBe('baru');
    expect(hidden.statusHistory.at(-1)).toMatchObject({
      fromStatus: 'baru',
      toStatus: 'disembunyikan',
      note: 'jeisjsh',
    });
  });

  it('stale proof photo with Hidden is rejected specifically, without proof it succeeds', async () => {
    const report = await makeReport();
    const proof = await makeProof(MOD.userId);
    await expect(
      updateReportStatus({
        reportId: report.id,
        actor: MOD,
        toStatus: 'disembunyikan',
        note: 'Konten melanggar aturan.',
        proofPhoto: proof,
      }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'status_proof_not_allowed' });

    const hidden = await updateReportStatus({
      reportId: report.id,
      actor: ADMIN,
      toStatus: 'disembunyikan',
      note: 'Konten melanggar aturan.',
      proofPhoto: null,
    });
    expect(hidden.status).toBe('disembunyikan');
  });

  it('full legal path: verified -> in progress -> resolved with proof -> reopen -> hide -> unhide restores', async () => {
    const report = await makeReport();
    const verified = await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'terverifikasi',
    });
    expect(verified.status).toBe('terverifikasi');

    const inProgress = await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'ditangani',
    });
    expect(inProgress.status).toBe('ditangani');

    await expect(
      updateReportStatus({ reportId: report.id, actor: MOD, toStatus: 'selesai' }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'status_proof_required' });

    const proof = await makeProof(MOD.userId);
    const resolved = await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'selesai',
      note: 'Sudah diperbaiki petugas.',
      proofPhoto: proof,
    });
    expect(resolved.status).toBe('selesai');
    expect(resolved.resolvedAt).not.toBeNull();

    await expect(
      updateReportStatus({ reportId: report.id, actor: MOD, toStatus: 'terverifikasi' }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'status_transition_invalid' });
    await expect(
      updateReportStatus({ reportId: report.id, actor: MOD, toStatus: 'ditangani' }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'status_reason_required' });

    const reopened = await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'ditangani',
      note: 'Ternyata rusak lagi.',
    });
    expect(reopened.status).toBe('ditangani');
    expect(reopened.resolvedAt).toBeNull();

    const hidden = await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'disembunyikan',
      note: 'Mengandung data pribadi.',
    });
    expect(hidden.statusBeforeHide).toBe('ditangani');

    await expect(
      updateReportStatus({
        reportId: report.id,
        actor: MOD,
        toStatus: 'baru',
        note: 'Sudah dibersihkan.',
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'status_transition_invalid' });
    await expect(
      updateReportStatus({ reportId: report.id, actor: MOD, toStatus: 'ditangani' }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'status_reason_required' });

    const restored = await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'ditangani',
      note: 'Sudah dibersihkan.',
    });
    expect(restored.status).toBe('ditangani');
    expect(restored.statusBeforeHide).toBeNull();
  });

  it('citizen cannot change status', async () => {
    const report = await makeReport();
    await expect(
      updateReportStatus({
        reportId: report.id,
        actor: session(uniq('citizen')),
        toStatus: 'terverifikasi',
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'forbidden' });
  });
});
