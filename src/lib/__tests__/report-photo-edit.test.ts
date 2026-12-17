import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ActiveSession } from '@/lib/auth-session';

const sessionState = vi.hoisted(() => ({
  current: null as ActiveSession | null,
}));
vi.mock('@/lib/auth-session', () => ({
  getServerSession: async () => sessionState.current,
}));

import { PATCH as editReportPatch } from '@/app/api/reports/[id]/route';
import {
  cleanupExpiredUploads,
  createReport,
  getMediaVisibility,
  getReportDetail,
  registerUpload,
  toggleVote,
  updateReportContent,
  updateReportStatus,
} from '@/features/reports/repository';

function session(userId: string, role: ActiveSession['role'] = 'user'): ActiveSession {
  return {
    userId,
    username: userId.replace(/[^a-z0-9.]/g, '.'),
    displayName: `Warga ${userId}`,
    role,
    mode: 'website',
  };
}
const MOD = session('mod-photo-edit', 'moderator');
let counter = 0;
function uniq(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}
async function makeUpload(ownerId: string) {
  const id = uniq('photo');
  const storagePath = `/api/media/${ownerId}/${id}.webp`;
  const thumbPath = `/api/media/${ownerId}/${id}_thumb.webp`;
  await registerUpload({ ownerId, storagePath, thumbPath, purpose: 'awal' });
  return { storagePath, thumbPath };
}
async function makeReport(
  author: ActiveSession,
  photos: Array<{ storagePath: string; thumbPath: string }> = [],
) {
  return createReport({
    author,
    title: `Trotoar rusak parah titik ${uniq('uji')}`,
    body: 'Paving terangkat dan membahayakan pejalan kaki yang melintas setiap hari.',
    regionSlug: 'kota-depok',
    categorySlug: 'jalan-trotoar',
    photos,
  });
}
async function verify(reportId: string) {
  await updateReportStatus({
    reportId,
    actor: MOD,
    toStatus: 'terverifikasi',
    note: 'Sudah dicek moderator.',
  });
}
async function readStore() {
  return JSON.parse(await fs.readFile(process.env.KFJ_LOCAL_STORE_PATH as string, 'utf8'));
}

describe('Report photo edit (A2)', () => {
  let tmpDir: string;
  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-photo-edit-'));
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
  });
  afterAll(async () => {
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.KFJ_USERS_STORE_PATH;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('adds a photo to a verified report: claims upload, resets votes, back to baru', async () => {
    const author = session(uniq('add-author'));
    const report = await makeReport(author);
    await toggleVote(report.id, uniq('add-voter'), 1);
    await verify(report.id);
    const before = await getReportDetail(report.id, author.userId);
    expect(before?.status).toBe('terverifikasi');
    expect(before?.voteCount).toBe(2);

    const photo = await makeUpload(author.userId);
    const edited = await updateReportContent({
      reportId: report.id,
      actorId: author.userId,
      expectedUpdatedAt: before!.updatedAt,
      title: before!.title,
      body: before!.body,
      photos: [photo],
    });
    expect(edited.status).toBe('baru');
    expect(edited.voteCount).toBe(1); // only the author auto-vote remains
    expect(edited.hasPhoto).toBe(true);
    expect(edited.primaryPhoto?.storagePath).toBe(photo.storagePath);
    expect(edited.photos.map((p) => p.storagePath)).toEqual([photo.storagePath]);
    expect(edited.editCount).toBe(1);

    const detail = await getReportDetail(report.id, author.userId);
    expect(detail?.status).toBe('baru');
    expect(detail?.photos).toHaveLength(1);
    expect(
      detail?.statusHistory.some((h) => h.fromStatus === 'terverifikasi' && h.toStatus === 'baru'),
    ).toBe(true);

    const db = await readStore();
    const history = db.editHistory.filter((h: { reportId: string }) => h.reportId === report.id);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      substantive: true,
      resetVoteCount: 1,
      previousPhotos: [],
      newPhotos: [photo.storagePath],
    });
    const upload = db.uploads.find(
      (u: { storagePath: string }) => u.storagePath === photo.storagePath,
    );
    expect(upload.usedByReportId).toBe(report.id);
    expect(upload.usedAt).not.toBeNull();
  });

  it('replaces and removes photos; removed upload expires for GC', async () => {
    const author = session(uniq('swap-author'));
    const first = await makeUpload(author.userId);
    const second = await makeUpload(author.userId);
    const report = await makeReport(author, [first, second]);
    await toggleVote(report.id, uniq('swap-voter'), 1);

    const replacement = await makeUpload(author.userId);
    const swapped = await updateReportContent({
      reportId: report.id,
      actorId: author.userId,
      expectedUpdatedAt: report.updatedAt,
      title: report.title,
      body: report.body,
      photos: [second, replacement],
    });
    expect(swapped.photos.map((p) => p.storagePath)).toEqual([
      second.storagePath,
      replacement.storagePath,
    ]);
    expect(swapped.voteCount).toBe(1);
    // Removed photo is no longer public.
    expect(await getMediaVisibility(first.storagePath, null)).toEqual({ allowed: false });

    const removed = await updateReportContent({
      reportId: report.id,
      actorId: author.userId,
      expectedUpdatedAt: swapped.updatedAt,
      title: report.title,
      body: report.body,
      photos: [],
    });
    expect(removed.photos).toHaveLength(0);
    expect(removed.hasPhoto).toBe(false);
    expect(removed.primaryPhoto).toBeNull();

    const db = await readStore();
    for (const gone of [first, second, replacement]) {
      const upload = db.uploads.find(
        (u: { storagePath: string }) => u.storagePath === gone.storagePath,
      );
      // Either already collected by the next mutation's GC, or expired and
      // unused so the next cleanup collects it.
      if (upload) {
        expect(upload.usedAt).toBeNull();
        expect(Date.parse(upload.expiresAt)).toBeLessThanOrEqual(Date.now());
      }
    }
    await cleanupExpiredUploads();
    const afterGc = await readStore();
    for (const gone of [first, second, replacement]) {
      expect(
        afterGc.uploads.some((u: { storagePath: string }) => u.storagePath === gone.storagePath),
      ).toBe(false);
    }
  });

  it('cancel (no save) changes nothing and does not consume the upload', async () => {
    const author = session(uniq('cancel-author'));
    const existing = await makeUpload(author.userId);
    const report = await makeReport(author, [existing]);
    await toggleVote(report.id, uniq('cancel-voter'), 1);
    const before = await getReportDetail(report.id, author.userId);

    // Dialog flow before cancel: a new photo was uploaded (registered) and
    // previewed, then the author cancels without saving.
    const pending = await makeUpload(author.userId);
    const after = await getReportDetail(report.id, author.userId);
    expect(after?.updatedAt).toBe(before?.updatedAt);
    expect(after?.photos.map((p) => p.storagePath)).toEqual([existing.storagePath]);
    expect(after?.voteCount).toBe(2);
    expect(after?.editCount).toBe(0);

    // The pending upload was not claimed by the cancelled edit: a later
    // real save can still use it.
    const edited = await updateReportContent({
      reportId: report.id,
      actorId: author.userId,
      expectedUpdatedAt: before!.updatedAt,
      title: before!.title,
      body: before!.body,
      photos: [existing, pending],
    });
    expect(edited.photos).toHaveLength(2);
  });

  it('rejects non-owner, other citizens\u2019 photos, used photos, and >3 photos', async () => {
    const author = session(uniq('guard-author'));
    const existing = await makeUpload(author.userId);
    const report = await makeReport(author, [existing]);
    await toggleVote(report.id, uniq('guard-voter'), 1);
    const base = {
      reportId: report.id,
      expectedUpdatedAt: report.updatedAt,
      title: report.title,
      body: report.body,
    };

    const strangerPhoto = await makeUpload(author.userId);
    await expect(
      updateReportContent({
        ...base,
        actorId: uniq('not-owner'),
        photos: [strangerPhoto],
      }),
    ).rejects.toMatchObject({ statusCode: 404 });

    const otherPhoto = await makeUpload(uniq('other-owner'));
    await expect(
      updateReportContent({ ...base, actorId: author.userId, photos: [otherPhoto] }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Own photo already claimed by another report cannot be reused.
    const otherReport = await makeReport(author, [await makeUpload(author.userId)]);
    const usedPhoto = otherReport.photos[0]!;
    await expect(
      updateReportContent({
        ...base,
        actorId: author.userId,
        photos: [{ storagePath: usedPhoto.storagePath, thumbPath: usedPhoto.thumbPath }],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    const four = await Promise.all([
      makeUpload(author.userId),
      makeUpload(author.userId),
      makeUpload(author.userId),
      makeUpload(author.userId),
    ]);
    await expect(
      updateReportContent({ ...base, actorId: author.userId, photos: four }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      updateReportContent({
        ...base,
        actorId: author.userId,
        photos: [
          {
            storagePath: '/examples/bandung-pothole.webp',
            thumbPath: '/examples/bandung-pothole-thumb.webp',
          },
        ],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Nothing changed through any of the rejected edits.
    const detail = await getReportDetail(report.id, author.userId);
    expect(detail?.updatedAt).toBe(report.updatedAt);
    expect(detail?.photos.map((p) => p.storagePath)).toEqual([existing.storagePath]);
    expect(detail?.voteCount).toBe(2);
    expect(detail?.editCount).toBe(0);
  });

  it('photos null and identical photo set keep votes and verified status', async () => {
    const author = session(uniq('noop-author'));
    const existing = await makeUpload(author.userId);
    const report = await makeReport(author, [existing]);
    await toggleVote(report.id, uniq('noop-voter'), 1);
    await verify(report.id);
    const before = await getReportDetail(report.id, author.userId);

    const textOnly = await updateReportContent({
      reportId: report.id,
      actorId: author.userId,
      expectedUpdatedAt: before!.updatedAt,
      title: before!.title,
      body: before!.body,
      photos: null,
    });
    expect(textOnly.status).toBe('terverifikasi');
    expect(textOnly.voteCount).toBe(2);
    expect(textOnly.photos.map((p) => p.storagePath)).toEqual([existing.storagePath]);

    const sameSet = await updateReportContent({
      reportId: report.id,
      actorId: author.userId,
      expectedUpdatedAt: textOnly.updatedAt,
      title: before!.title,
      body: before!.body,
      photos: [existing],
    });
    expect(sameSet.status).toBe('terverifikasi');
    expect(sameSet.voteCount).toBe(2);
  });

  it('stale expectedUpdatedAt and handled reports reject photo edits', async () => {
    const author = session(uniq('stale-author'));
    const report = await makeReport(author);
    const photo = await makeUpload(author.userId);
    await expect(
      updateReportContent({
        reportId: report.id,
        actorId: author.userId,
        expectedUpdatedAt: new Date(Date.now() - 60_000).toISOString(),
        title: report.title,
        body: report.body,
        photos: [photo],
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'ditangani',
      note: 'Sedang ditangani dinas.',
    });
    const resolved = await getReportDetail(report.id, author.userId);
    await expect(
      updateReportContent({
        reportId: report.id,
        actorId: author.userId,
        expectedUpdatedAt: resolved!.updatedAt,
        title: report.title,
        body: report.body,
        photos: [photo],
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('API PATCH accepts photos, validates shape, and rejects foreign uploads', async () => {
    const author = session(uniq('api-author'));
    const report = await makeReport(author);
    const photo = await makeUpload(author.userId);
    sessionState.current = author;
    const patch = (body: unknown) =>
      editReportPatch(
        new Request(`http://localhost:3000/api/reports/${report.id}`, {
          method: 'PATCH',
          headers: {
            'content-type': 'application/json',
            host: 'localhost:3000',
            origin: 'http://localhost:3000',
          },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ id: report.id }) },
      );
    const base = {
      title: report.title,
      body: report.body,
      expectedUpdatedAt: report.updatedAt,
    };

    expect((await patch({ ...base, photos: 'bukan-array' })).status).toBe(400);
    expect((await patch({ ...base, photos: [photo, photo, photo, photo] })).status).toBe(400);
    expect((await patch({ ...base, photos: [{ storagePath: 1 }] })).status).toBe(400);

    const foreign = await makeUpload(uniq('api-other'));
    expect((await patch({ ...base, photos: [foreign] })).status).toBe(400);

    const ok = await patch({ ...base, photos: [photo] });
    expect(ok.status).toBe(200);
    const content = await ok.json();
    expect(content.photos.map((p: { storagePath: string }) => p.storagePath)).toEqual([
      photo.storagePath,
    ]);
    expect(content.hasPhoto).toBe(true);

    sessionState.current = null;
    expect((await patch({ ...base, photos: [] })).status).toBe(401);
  });
});
