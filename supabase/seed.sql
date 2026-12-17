-- seed.sql
-- Development example data ONLY. Every report inserted here MUST set is_seed = true
-- so public statistics exclude seed rows by default.
-- Run after creating at least one user in auth.users (or via local Supabase seed).

DO $$
DECLARE
  demo_author uuid;
  mod_actor uuid;
  reg_kota_bandung integer;
  reg_kota_bekasi integer;
  reg_kab_bandung integer;
  cat_jalan integer;
  cat_lampu integer;
  cat_drainase integer;
BEGIN
  SELECT id INTO demo_author FROM public.profiles ORDER BY created_at ASC LIMIT 1;
  SELECT id INTO mod_actor FROM public.profiles WHERE role IN ('moderator', 'admin') LIMIT 1;

  IF demo_author IS NULL THEN
    RAISE NOTICE 'Lewati seed laporan contoh: belum ada pengguna di public.profiles.';
    RETURN;
  END IF;

  SELECT id INTO reg_kota_bandung FROM public.regions WHERE slug = 'kota-bandung';
  SELECT id INTO reg_kota_bekasi FROM public.regions WHERE slug = 'kota-bekasi';
  SELECT id INTO reg_kab_bandung FROM public.regions WHERE slug = 'kab-bandung';
  SELECT id INTO cat_jalan FROM public.categories WHERE slug = 'jalan-trotoar';
  SELECT id INTO cat_lampu FROM public.categories WHERE slug = 'lampu-jalan';
  SELECT id INTO cat_drainase FROM public.categories WHERE slug = 'drainase-banjir';

  INSERT INTO public.reports (
    id, author_id, region_id, category_id, title, body, status, district_name, location_label, is_seed, created_at
  )
  VALUES
    (
      '11111111-1111-4111-8111-111111111101',
      demo_author,
      reg_kota_bandung,
      cat_jalan,
      '[Contoh] Jalan berlubang di jalur lambat dekat persimpangan buah batu',
      'Laporan contoh untuk pengujian feed: lubang melebar setelah hujan deras dan membahayakan pengendara motor.',
      'terverifikasi',
      'Buahbatu',
      'Jalur arteri selatan',
      true,
      now() - interval '2 days'
    ),
    (
      '11111111-1111-4111-8111-111111111102',
      demo_author,
      reg_kota_bekasi,
      cat_lampu,
      '[Contoh] Enam tiang lampu PJU mati total sepanjang akses menuju terminal',
      'Laporan contoh untuk pengujian status ditangani: jalan menjadi gelap pada malam hari.',
      'ditangani',
      'Bekasi Timur',
      'Akses jalan utama',
      true,
      now() - interval '5 days'
    ),
    (
      '11111111-1111-4111-8111-111111111103',
      demo_author,
      reg_kab_bandung,
      cat_drainase,
      '[Contoh] Saluran drainase tersumbat endapan menyebabkan genangan rutin',
      'Laporan contoh untuk pengujian filter wilayah Kabupaten vs Kota.',
      'baru',
      'Dayeuhkolot',
      'Jalan penghubung selatan',
      true,
      now() - interval '1 day'
    )
  ON CONFLICT (id) DO NOTHING;

  IF mod_actor IS NOT NULL THEN
    INSERT INTO public.status_history (report_id, from_status, to_status, actor_id, note)
    VALUES (
      '11111111-1111-4111-8111-111111111101',
      'baru',
      'terverifikasi',
      mod_actor,
      'Verifikasi data contoh awal'
    )
    ON CONFLICT DO NOTHING;
  END IF;
END
$$;
