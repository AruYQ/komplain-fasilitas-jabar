import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addComment,
  cleanupExpiredUploads,
  createContentFlag,
  createReport,
  findDuplicateCandidates,
  getMediaVisibility,
  getPublicUserProfile,
  getReportDetail,
  queryFeedReports,
  registerUpload,
  reviewContentFlag,
  searchPlatform,
  toggleVote,
  updateReportContent,
  updateReportStatus,
} from '@/features/reports/repository';
import type { ActiveSession } from '@/lib/auth-session';
import { extractWebsiteAccountRows } from '@/lib/auth-users-store';
import {
  graphemeLength,
  sanitizeIdentityText,
  sanitizePlainText,
} from '@/lib/security/input-sanitizer';
import {
  checkDistributedRateLimit,
  checkIpRateLimit,
  getClientIp,
  readJsonObjectBody,
} from '@/lib/security/request-guard';

function session(userId: string, role: ActiveSession['role'] = 'user'): ActiveSession {
  return {
    userId,
    username: userId.replace(/[^a-z0-9.]/g, '.'),
    displayName: `Warga ${userId}`,
    role,
    mode: 'website',
  };
}
const MOD = session('mod-integrity', 'moderator');
let counter = 0;
function uniq(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}
async function makeReport(
  author = session(uniq('author')),
  overrides: Record<string, unknown> = {},
) {
  return createReport({
    author,
    title: `Lampu jalan mati total titik ${uniq('uji')}`,
    body: 'Sudah tiga malam gelap dan membahayakan pejalan kaki yang melintas di sini.',
    regionSlug: 'kota-bekasi',
    categorySlug: 'lampu-jalan',
    ...overrides,
  } as Parameters<typeof createReport>[0]);
}
async function makeUpload(ownerId: string, purpose = 'awal') {
  const id = uniq('photo');
  const storagePath = `/api/media/${ownerId}/${id}.webp`;
  const thumbPath = `/api/media/${ownerId}/${id}_thumb.webp`;
  await registerUpload({ ownerId, storagePath, thumbPath, purpose });
  return { storagePath, thumbPath };
}

describe('Backend integrity (A+D)', () => {
  let tmpDir: string;
  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-integrity-'));
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
  });
  afterAll(async () => {
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.KFJ_USERS_STORE_PATH;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('1: raw XFF is untrusted, subject bucket survives IP rotation', async () => {
    const spoofed = new Request('http://localhost/api/x', {
      headers: { 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '5.6.7.8' },
    });
    expect(getClientIp(spoofed)).toBe('local-client');
    const vercel = new Request('http://localhost/api/x', {
      headers: { 'x-vercel-id': 'iad1::abc', 'x-vercel-forwarded-for': '9.9.9.9' },
    });
    expect(getClientIp(vercel)).toBe('9.9.9.9');

    const bucket = uniq('bucket');
    const reqA = new Request('http://localhost/api/x', {
      headers: { 'x-vercel-id': 'a', 'x-vercel-forwarded-for': '10.0.0.1' },
    });
    const reqB = new Request('http://localhost/api/x', {
      headers: { 'x-vercel-id': 'b', 'x-vercel-forwarded-for': '10.0.0.2' },
    });
    expect(checkIpRateLimit(reqA, bucket, 2, 60_000, 'user-rotate')).toBeNull();
    expect(checkIpRateLimit(reqB, bucket, 2, 60_000, 'user-rotate')).toBeNull();
    // Third hit from yet another IP still hits the subject bucket.
    const reqC = new Request('http://localhost/api/x', {
      headers: { 'x-vercel-id': 'c', 'x-vercel-forwarded-for': '10.0.0.3' },
    });
    expect(checkIpRateLimit(reqC, bucket, 2, 60_000, 'user-rotate')?.status).toBe(429);
    // Sensitive distributed limiter enforces L1 in local mode too.
    const sensitiveBucket = uniq('sensitive');
    expect(
      await checkDistributedRateLimit(reqA, sensitiveBucket, 1, 60_000, 'admin-1', {
        sensitive: true,
      }),
    ).toBeNull();
    expect(
      (
        await checkDistributedRateLimit(reqB, sensitiveBucket, 1, 60_000, 'admin-1', {
          sensitive: true,
        })
      )?.status,
    ).toBe(429);
  });

  it('2+6: status machine, proof bound to selesai transition, reopen clears resolvedAt', async () => {
    const report = await makeReport();
    await expect(
      updateReportStatus({ reportId: report.id, actor: MOD, toStatus: 'baru' }),
    ).rejects.toMatchObject({ statusCode: 409 });
    const ghostProof = {
      storagePath: '/api/media/mod-integrity/ghost.webp',
      thumbPath: '/api/media/mod-integrity/ghost_thumb.webp',
    };
    await expect(
      updateReportStatus({
        reportId: report.id,
        actor: MOD,
        toStatus: 'selesai',
        proofPhoto: ghostProof,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    const proof = await makeUpload(MOD.userId, 'bukti_selesai');
    await expect(
      updateReportStatus({
        reportId: report.id,
        actor: MOD,
        toStatus: 'ditangani',
        proofPhoto: proof,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    const resolved = await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'selesai',
      note: 'Sudah diperbaiki petugas.',
      proofPhoto: proof,
    });
    expect(resolved.resolvedAt).not.toBeNull();
    // Proof upload is now used; cannot be reused for another report.
    const other = await makeReport();
    await expect(
      updateReportStatus({
        reportId: other.id,
        actor: MOD,
        toStatus: 'selesai',
        proofPhoto: proof,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    // Illegal selesai -> baru; reopen needs reason and clears resolvedAt.
    await expect(
      updateReportStatus({ reportId: report.id, actor: MOD, toStatus: 'baru' }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      updateReportStatus({ reportId: report.id, actor: MOD, toStatus: 'ditangani' }),
    ).rejects.toMatchObject({ statusCode: 400 });
    const reopened = await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'ditangani',
      note: 'Ternyata rusak lagi.',
    });
    expect(reopened.resolvedAt).toBeNull();
    // Second selesai needs a NEW proof, not the bound old one.
    await expect(
      updateReportStatus({ reportId: report.id, actor: MOD, toStatus: 'selesai' }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('3: auto-verify excludes author vote, open flag holds, create lengths suffice', async () => {
    const author = session(uniq('av-author'));
    const photo = await makeUpload(author.userId);
    const report = await createReport({
      author,
      title: 'Jalan rusak parah', // 17 graphemes, body below create minimums only
      body: 'Lubang besar membahayakan.',
      regionSlug: 'kota-bogor',
      categorySlug: 'jalan-trotoar',
      photos: [photo],
    });
    for (let i = 0; i < 4; i += 1) {
      const vote = await toggleVote(report.id, uniq('av-voter'), 1);
      expect(vote.autoVerified).toBe(false); // 4 non-author + author != threshold
    }
    const flagger = session(uniq('av-flagger'));
    await createContentFlag({
      reporter: flagger,
      targetType: 'report',
      targetId: report.id,
      reason: 'Perlu dicek moderator dulu.',
    });
    const fifth = await toggleVote(report.id, uniq('av-voter'), 1);
    expect(fifth.autoVerified).toBe(false); // open flag holds verification
    const detail = await getReportDetail(report.id, author.userId);
    expect(detail?.status).toBe('baru');
  });

  it('4: substantive edit resets non-author votes, keeps comments, records editedAt', async () => {
    const author = session(uniq('edit-author'));
    const report = await makeReport(author);
    await toggleVote(report.id, uniq('edit-voter'), 1);
    await addComment({
      reportId: report.id,
      author: session(uniq('edit-commenter')),
      body: 'Saya juga melihatnya.',
    });
    const edited = await updateReportContent({
      reportId: report.id,
      actorId: author.userId,
      expectedUpdatedAt: report.updatedAt,
      title: 'Drainase meluap parah sekali',
      body: 'Air meluap ke jalan setiap hujan deras dan menggenangi rumah warga sekitar.',
    });
    expect(edited.editedAt).not.toBeNull();
    expect(edited.editCount).toBe(1);
    const detail = await getReportDetail(report.id, author.userId);
    expect(detail?.voteCount).toBe(1); // only author auto-vote remains
    expect(detail?.comments).toHaveLength(1);
    expect(detail?.editedAt).toBe(edited.editedAt);
    expect(detail?.editCount).toBe(1);
  });

  it('5+6: hidden media visibility, ghost/other uploads rejected, orphan GC', async () => {
    const author = session(uniq('media-author'));
    const photo = await makeUpload(author.userId);
    const report = await createReport({
      author,
      title: 'Trotoar rusak membahayakan warga',
      body: 'Paving terangkat dan sering membuat pejalan kaki tersandung di malam hari.',
      regionSlug: 'kota-depok',
      categorySlug: 'jalan-trotoar',
      photos: [photo],
    });
    expect(await getMediaVisibility(photo.storagePath, null)).toMatchObject({ allowed: true });
    await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'disembunyikan',
      note: 'Konten perlu ditinjau ulang.',
    });
    expect(await getMediaVisibility(photo.storagePath, null)).toEqual({ allowed: false });
    expect(
      await getMediaVisibility(photo.storagePath, { userId: author.userId, isModerator: false }),
    ).toMatchObject({ allowed: true, isPublic: false });
    expect(
      await getMediaVisibility(photo.storagePath, { userId: MOD.userId, isModerator: true }),
    ).toMatchObject({ allowed: true });

    // Other people's upload and ghost URL cannot be claimed.
    const otherPhoto = await makeUpload(uniq('other-owner'));
    await expect(
      makeReport(session(uniq('claimer')), { photos: [otherPhoto] }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(
      makeReport(session(uniq('ghost')), {
        photos: [
          {
            storagePath: '/api/media/ghost/abc123.webp',
            thumbPath: '/api/media/ghost/abc123_thumb.webp',
          },
        ],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Expired orphan is collected.
    const orphan = await makeUpload(uniq('orphan-owner'));
    const storePath = process.env.KFJ_LOCAL_STORE_PATH as string;
    const db = JSON.parse(await fs.readFile(storePath, 'utf8'));
    for (const upload of db.uploads) {
      if (upload.storagePath === orphan.storagePath) {
        upload.expiresAt = new Date(Date.now() - 1000).toISOString();
      }
    }
    await fs.writeFile(storePath, JSON.stringify(db), 'utf8');
    expect(await cleanupExpiredUploads()).toBeGreaterThanOrEqual(1);
    expect(await getMediaVisibility(orphan.storagePath, null)).toEqual({ allowed: false });
  });

  it('8: JSON body validation rejects arrays, dangerous keys, oversize streams', async () => {
    const arrayBody = new Request('http://localhost/api/x', {
      method: 'POST',
      body: JSON.stringify([1, 2]),
      headers: { 'content-type': 'application/json' },
    });
    const arrayResult = await readJsonObjectBody(arrayBody);
    expect(arrayResult.ok).toBe(false);
    if (!arrayResult.ok) expect(arrayResult.response.status).toBe(400);

    const dangerous = new Request('http://localhost/api/x', {
      method: 'POST',
      body: '{"__proto__":{"polluted":true}}',
      headers: { 'content-type': 'application/json' },
    });
    expect((await readJsonObjectBody(dangerous)).ok).toBe(false);

    const oversize = new Request('http://localhost/api/x', {
      method: 'POST',
      body: JSON.stringify({ title: 'x'.repeat(5000) }),
      headers: { 'content-type': 'application/json' },
    });
    const oversizeResult = await readJsonObjectBody(oversize, 1024);
    expect(oversizeResult.ok).toBe(false);
    if (!oversizeResult.ok) expect(oversizeResult.response.status).toBe(413);
  });

  it('9: every core RPC called in code has a canonical migration definition', async () => {
    const root = process.cwd();
    const migrationSql = (
      await Promise.all(
        (await fs.readdir(path.join(root, 'supabase/migrations')))
          .filter((name) => name.endsWith('.sql'))
          .map((name) => fs.readFile(path.join(root, 'supabase/migrations', name), 'utf8')),
      )
    ).join('\n');
    // Live bridge dump + canonical website-account RPCs are in 0011 (2026-12-17).
    const called = new Set<string>();
    async function walk(dir: string): Promise<void> {
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
          const text = await fs.readFile(full, 'utf8');
          for (const match of text.matchAll(/\.rpc\('(kfj_[a-z_]+)'/g)) {
            if (match[1]) called.add(match[1]);
          }
        }
      }
    }
    await walk(path.join(root, 'src'));
    for (const rpc of called) {
      expect(migrationSql, rpc).toContain(`FUNCTION public.${rpc}(`);
    }
    // Rerun safety after the 42P13 rollback: exact-signature drops first.
    expect(migrationSql).toContain(
      'DROP FUNCTION IF EXISTS public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text);',
    );
    expect(migrationSql).toContain('DROP VIEW IF EXISTS public.report_summaries;');
    const migration0011 = await fs.readFile(
      path.join(root, 'supabase/migrations/0011_backend_integrity.sql'),
      'utf8',
    );
    expect(migration0011).not.toContain('CREATE OR REPLACE FUNCTION');
    // Website-account RPC contract: canonical payload signature, credential
    // rows from the private table, wrong-contract live overload dropped.
    expect(migration0011).toContain(
      'DROP FUNCTION IF EXISTS public.kfj_website_account_upsert(text, uuid, text, text, text, text, text, text, text);',
    );
    expect(migration0011).toContain(
      'CREATE FUNCTION public.kfj_website_account_upsert(p_secret text, p_payload jsonb)',
    );
    expect(migration0011).toContain("'kfj_website_account_upsert(text, jsonb)'");
    expect(migration0011).toContain('FROM private.website_accounts a');
    for (const field of [
      'password_hash',
      'email_verified',
      'terms_accepted_at',
      'failed_login_attempts',
      'locked_until',
      'otp_hash',
      'otp_salt',
      'otp_expires_at',
      'otp_attempts',
      'otp_last_sent_at',
      'otp_purpose',
      'avatar_url',
      'banner_url',
      'updated_at',
    ]) {
      expect(migration0011, field).toContain(field);
    }
    expect(extractWebsiteAccountRows([{ id: 'a' }])).toEqual([{ id: 'a' }]);
    expect(extractWebsiteAccountRows({ items: [{ id: 'b' }] })).toEqual([{ id: 'b' }]);
    expect(extractWebsiteAccountRows({ items: 'nope' })).toEqual([]);
    expect(extractWebsiteAccountRows(null)).toEqual([]);
    // 0012: stale pre-0011 RPC overloads caused PGRST203 on vote/rating in
    // production; the cleanup drops every non-canonical overload.
    const migration0012 = await fs.readFile(
      path.join(root, 'supabase/migrations/0012_rpc_overload_cleanup.sql'),
      'utf8',
    );
    expect(migration0012).toContain("'public.kfj_toggle_vote(text, uuid, uuid, integer)'");
    expect(migration0012).toContain(
      "'public.kfj_submit_region_rating(text, text, uuid, integer, text)'",
    );
    // All app-called RPCs covered, not only the 0011 grant list.
    for (const rpc of [
      'kfj_consume_rate_limit',
      'kfj_create_notification',
      'kfj_notify_region_followers',
      'kfj_set_region_follows',
      'kfj_get_region_follows',
      'kfj_mark_notifications_read',
      'kfj_update_profile',
      'kfj_admin_set_profile_role',
      'kfj_list_non_dummy_profiles',
    ]) {
      expect(migration0012, rpc).toContain(`('${rpc}', 'public.${rpc}(`);
    }
    // Robust: null-safe signature resolution + dependent guard, no
    // regprocedure cast that would roll back the whole migration.
    expect(migration0012).toContain('to_regprocedure(canon.signature)');
    expect(migration0012).toContain("d.deptype = 'n'");
    expect(migration0012).not.toContain('::regprocedure::oid');
  });

  it('10+33: concurrent creates respect hourly cap; corrupt store quarantines', async () => {
    const author = session(uniq('burst-author'));
    const results = await Promise.allSettled(
      Array.from({ length: 9 }, (_, i) =>
        createReport({
          author,
          title: `Laporan serentak nomor ${i} di Bekasi`,
          body: 'Isi laporan serentak untuk menguji batas per jam yang atomik.',
          regionSlug: 'kota-bekasi',
          categorySlug: 'lainnya',
        }),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(4);

    const storePath = process.env.KFJ_LOCAL_STORE_PATH as string;
    const backup = await fs.readFile(storePath, 'utf8');
    await fs.writeFile(storePath, '{corrupt json', 'utf8');
    await expect(queryFeedReports()).rejects.toMatchObject({ statusCode: 503 });
    const files = await fs.readdir(path.dirname(storePath));
    expect(files.some((name) => name.includes('.corrupt-'))).toBe(true);
    await fs.writeFile(storePath, backup, 'utf8');
  });

  it('11: flag threshold auto-hides, dismiss restores, self-flag and re-flag rules', async () => {
    const author = session(uniq('flag-author'));
    const report = await makeReport(author);
    await expect(
      createContentFlag({
        reporter: author,
        targetType: 'report',
        targetId: report.id,
        reason: 'Melaporkan diri sendiri.',
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    const flags = [];
    for (let i = 0; i < 3; i += 1) {
      flags.push(
        await createContentFlag({
          reporter: session(uniq('flagger')),
          targetType: 'report',
          targetId: report.id,
          reason: `Aduan warga nomor ${i} untuk ditinjau.`,
        }),
      );
    }
    expect(await getReportDetail(report.id, null)).toBeNull(); // auto-hidden
    for (const flag of flags) {
      await reviewContentFlag({ flagId: flag.id, actor: MOD, state: 'dismissed' });
    }
    const restored = await getReportDetail(report.id, null);
    expect(restored?.status).toBe('baru');
    // Re-flag after dismissal is allowed.
    const reflag = await createContentFlag({
      reporter: session(uniq('reflagger')),
      targetType: 'report',
      targetId: report.id,
      reason: 'Bukti baru muncul lagi.',
    });
    expect(reflag.state).toBe('open');
    await expect(
      reviewContentFlag({ flagId: flags[0]?.id as string, actor: MOD, state: 'reviewed' }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('12+29: bidi/zero-width stripped, emoji and grapheme lengths honored', async () => {
    expect(sanitizePlainText('Jalan\u202E rusak\u200B parah')).toBe('Jalan rusak parah');
    expect(sanitizeIdentityText('Budi\u2066 Santoso')).toBe('Budi Santoso');
    expect(sanitizePlainText('Keluarga 👨‍👩‍👧 aman')).toContain('👨‍👩‍👧');
    expect(graphemeLength('👨‍👩‍👧')).toBe(1);
    // Overlong title is rejected explicitly, never silently truncated.
    await expect(
      makeReport(session(uniq('long')), { title: 'a'.repeat(161) }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(makeReport(session(uniq('short')), { title: 'pendek' })).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('19: search token-AND, totals, pagination, invalid region, seed opt-in', async () => {
    const author = session(uniq('search-author'));
    await createReport({
      author,
      title: 'Zqxalpha drainase meluap',
      body: 'Genangan zqxbeta muncul setiap hujan deras di kawasan ini.',
      regionSlug: 'kota-bogor',
      categorySlug: 'drainase-banjir',
    });
    const both = await searchPlatform('zqxalpha zqxbeta', null, 'reports');
    expect(both.totals.reports).toBe(1);
    expect(both.invalidRegion).toBe(false);
    const missingToken = await searchPlatform('zqxalpha tidakada', null, 'reports');
    expect(missingToken.totals.reports).toBe(0);

    const invalid = await searchPlatform('zqxalpha', 'kota-ngawur', 'all');
    expect(invalid.invalidRegion).toBe(true);
    expect(invalid.totals).toEqual({ reports: 0, profiles: 0, regions: 0, categories: 0 });

    const page1 = await searchPlatform('lampu', null, 'reports', { page: 1, pageSize: 2 });
    expect(page1.reports).toHaveLength(2);
    expect(page1.totals.reports).toBeGreaterThan(2);
    const page2 = await searchPlatform('lampu', null, 'reports', { page: 2, pageSize: 2 });
    expect(page2.reports[0]?.id).not.toBe(page1.reports[0]?.id);
    // Legacy numeric limit still works.
    const legacy = await searchPlatform('lampu', null, 'reports', 3);
    expect(legacy.page).toBe(1);
    expect(legacy.pageSize).toBe(3);

    // Seed reports are labeled (isSeed) by default in search; explicit
    // includeSeed:false hides them (statistics remain real-only).
    const seedDefault = await searchPlatform('bandung', null, 'reports', { pageSize: 50 });
    expect(seedDefault.reports.some((r) => r.isSeed)).toBe(true);
    const seedHidden = await searchPlatform('bandung', null, 'reports', {
      pageSize: 50,
      includeSeed: false,
    });
    expect(seedHidden.reports.every((r) => !r.isSeed)).toBe(true);
    expect(seedDefault.totals.reports).toBeGreaterThan(seedHidden.totals.reports);
  });

  it('20: feed excludes seed before limit', async () => {
    const feed = await queryFeedReports({ includeSeed: false, limit: 5, sort: 'terbaru' });
    expect(feed.items).toHaveLength(5);
    expect(feed.items.every((item) => !item.isSeed)).toBe(true);
  });

  it('30: identical comments limited, depth capped, hidden subtree pruned', async () => {
    const report = await makeReport();
    const commenter = session(uniq('commenter'));
    await addComment({ reportId: report.id, author: commenter, body: 'Komentar sama persis.' });
    await addComment({ reportId: report.id, author: commenter, body: 'Komentar sama persis.' });
    await expect(
      addComment({ reportId: report.id, author: commenter, body: 'Komentar sama persis.' }),
    ).rejects.toMatchObject({ statusCode: 429 });

    let parentId: string | null = null;
    for (let depth = 0; depth < 5; depth += 1) {
      const created = await addComment({
        reportId: report.id,
        author: session(uniq('depth')),
        body: `Balasan kedalaman ${depth} yang unik.`,
        parentId,
      });
      parentId = created.id;
    }
    await expect(
      addComment({
        reportId: report.id,
        author: session(uniq('depth')),
        body: 'Balasan terlalu dalam sekali.',
        parentId,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('31+32: seed/selesai locked, author cannot downvote self, net floor, duplicates include selesai', async () => {
    const seedFeed = await queryFeedReports({ includeSeed: true, limit: 50 });
    const seed = seedFeed.items.find((item) => item.isSeed);
    expect(seed).toBeDefined();
    await expect(toggleVote(seed?.id as string, uniq('seed-voter'), 1)).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(
      addComment({
        reportId: seed?.id as string,
        author: session(uniq('seed-commenter')),
        body: 'Halo contoh.',
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    const author = session(uniq('floor-author'));
    const report = await makeReport(author);
    await expect(toggleVote(report.id, author.userId, -1)).rejects.toMatchObject({
      statusCode: 403,
    });
    await toggleVote(report.id, uniq('down1'), -1);
    const floored = await toggleVote(report.id, uniq('down2'), -1);
    expect(floored.voteCount).toBe(0);

    const proof = await makeUpload(MOD.userId, 'bukti_selesai');
    await updateReportStatus({
      reportId: report.id,
      actor: MOD,
      toStatus: 'selesai',
      note: 'Selesai diperbaiki.',
      proofPhoto: proof,
    });
    await expect(toggleVote(report.id, uniq('late-voter'), 1)).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(
      addComment({
        reportId: report.id,
        author: session(uniq('late')),
        body: 'Komentar terlambat.',
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    const duplicates = await findDuplicateCandidates({
      regionSlug: 'kota-bekasi',
      categorySlug: 'lampu-jalan',
      title: report.title,
    });
    expect(duplicates.some((d) => d.id === report.id && d.status === 'selesai')).toBe(true);
  });

  it('19b: profile totalComments is the actual count, not the page size', async () => {
    const author = session(uniq('profile-author'));
    const report = await makeReport(author);
    const commenter = session(uniq('profile-commenter'));
    for (let i = 0; i < 3; i += 1) {
      await addComment({
        reportId: report.id,
        author: commenter,
        body: `Komentar profil nomor ${i} yang berbeda.`,
      });
    }
    const profile = await getPublicUserProfile(commenter.username);
    expect(profile?.stats.totalComments).toBe(3);
  });
});
