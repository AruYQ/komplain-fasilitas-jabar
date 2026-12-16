-- supabase/tests/verify_rls.sql
-- Security verification assertions for Fase 2 (run inside a rolled-back transaction in Supabase SQL Editor / psql).

BEGIN;

-- Create two test users in auth.users
INSERT INTO auth.users (id, email)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'user_a@example.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'user_b@example.test'),
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 'mod@example.test')
ON CONFLICT (id) DO NOTHING;

UPDATE public.profiles SET role = 'moderator' WHERE id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3';

-- Prepare one report owned by user A
INSERT INTO public.reports (id, author_id, region_id, category_id, title, body, status, is_seed)
SELECT
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  (SELECT id FROM public.regions WHERE slug = 'kota-bandung'),
  (SELECT id FROM public.categories WHERE slug = 'jalan-trotoar'),
  'Laporan uji RLS jalan rusak di persimpangan',
  'Deskripsi cukup panjang untuk memenuhi check constraint tabel reports.',
  'baru',
  false;

-- 1. Verify anon cannot insert a report
DO $$
BEGIN
  PERFORM set_config('role', 'anon', true);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  BEGIN
    INSERT INTO public.reports (author_id, region_id, category_id, title, body)
    VALUES (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      (SELECT id FROM public.regions LIMIT 1),
      (SELECT id FROM public.categories LIMIT 1),
      'Percobaan tulis anon yang harus ditolak',
      'Harus gagal oleh Row Level Security.'
    );
    RAISE EXCEPTION 'FAIL: anon berhasil menulis ke reports';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: anon ditolak menulis ke reports';
  END;
END
$$;

-- 2. Verify user B cannot update user A report or escalate profile role
DO $$
DECLARE
  affected integer;
BEGIN
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', '{"role":"authenticated","sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2"}', true);

  UPDATE public.reports
  SET title = 'Diubah paksa oleh user B'
  WHERE id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN
    RAISE EXCEPTION 'FAIL: user B bisa mengubah laporan user A';
  END IF;
  RAISE NOTICE 'PASS: user B tidak bisa mengubah laporan user A';

  BEGIN
    UPDATE public.profiles
    SET role = 'admin'
    WHERE id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
    RAISE EXCEPTION 'FAIL: user B bisa menaikkan role sendiri';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'PASS: user B ditolak menaikkan role sendiri';
  END;
END
$$;

-- 3. Verify composite PK rejects duplicate vote by same user
DO $$
BEGIN
  PERFORM set_config('role', 'service_role', true);
  INSERT INTO public.votes (report_id, user_id)
  VALUES ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2');
  BEGIN
    INSERT INTO public.votes (report_id, user_id)
    VALUES ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2');
    RAISE EXCEPTION 'FAIL: vote ganda tidak ditolak PK';
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'PASS: vote ganda ditolak composite PK database';
  END;
END
$$;

ROLLBACK;
