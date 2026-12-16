-- 0003_seed_regions_categories.sql
-- Master reference data: 27 West Java regencies/cities (18 kabupaten + 9 kota) and 9 facility categories

INSERT INTO public.regions (slug, name, display_name, type, tile_x, tile_y)
VALUES
  -- 18 Kabupaten
  ('kab-bandung', 'Bandung', 'Kab. Bandung', 'kabupaten', 3, 3),
  ('kab-bandung-barat', 'Bandung Barat', 'Kab. Bandung Barat', 'kabupaten', 2, 2),
  ('kab-bekasi', 'Bekasi', 'Kab. Bekasi', 'kabupaten', 1, 0),
  ('kab-bogor', 'Bogor', 'Kab. Bogor', 'kabupaten', 0, 1),
  ('kab-ciamis', 'Ciamis', 'Kab. Ciamis', 'kabupaten', 6, 3),
  ('kab-cianjur', 'Cianjur', 'Kab. Cianjur', 'kabupaten', 1, 2),
  ('kab-cirebon', 'Cirebon', 'Kab. Cirebon', 'kabupaten', 6, 1),
  ('kab-garut', 'Garut', 'Kab. Garut', 'kabupaten', 3, 4),
  ('kab-indramayu', 'Indramayu', 'Kab. Indramayu', 'kabupaten', 5, 0),
  ('kab-karawang', 'Karawang', 'Kab. Karawang', 'kabupaten', 2, 0),
  ('kab-kuningan', 'Kuningan', 'Kab. Kuningan', 'kabupaten', 6, 2),
  ('kab-majalengka', 'Majalengka', 'Kab. Majalengka', 'kabupaten', 5, 2),
  ('kab-pangandaran', 'Pangandaran', 'Kab. Pangandaran', 'kabupaten', 6, 4),
  ('kab-purwakarta', 'Purwakarta', 'Kab. Purwakarta', 'kabupaten', 2, 1),
  ('kab-subang', 'Subang', 'Kab. Subang', 'kabupaten', 3, 0),
  ('kab-sukabumi', 'Sukabumi', 'Kab. Sukabumi', 'kabupaten', 0, 3),
  ('kab-sumedang', 'Sumedang', 'Kab. Sumedang', 'kabupaten', 4, 1),
  ('kab-tasikmalaya', 'Tasikmalaya', 'Kab. Tasikmalaya', 'kabupaten', 4, 4),
  -- 9 Kota
  ('kota-bandung', 'Bandung', 'Kota Bandung', 'kota', 3, 2),
  ('kota-banjar', 'Banjar', 'Kota Banjar', 'kota', 7, 3),
  ('kota-bekasi', 'Bekasi', 'Kota Bekasi', 'kota', 0, 0),
  ('kota-bogor', 'Bogor', 'Kota Bogor', 'kota', 0, 2),
  ('kota-cimahi', 'Cimahi', 'Kota Cimahi', 'kota', 2, 3),
  ('kota-cirebon', 'Cirebon', 'Kota Cirebon', 'kota', 7, 1),
  ('kota-depok', 'Depok', 'Kota Depok', 'kota', 1, 1),
  ('kota-sukabumi', 'Sukabumi', 'Kota Sukabumi', 'kota', 1, 3),
  ('kota-tasikmalaya', 'Tasikmalaya', 'Kota Tasikmalaya', 'kota', 5, 3)
ON CONFLICT (slug) DO UPDATE
SET
  name = EXCLUDED.name,
  display_name = EXCLUDED.display_name,
  type = EXCLUDED.type,
  tile_x = EXCLUDED.tile_x,
  tile_y = EXCLUDED.tile_y;

INSERT INTO public.categories (slug, name, icon, examples, sort_order)
VALUES
  ('jalan-trotoar', 'Jalan & Trotoar', 'road', 'Lubang, trotoar rusak/terhalang', 1),
  ('lampu-jalan', 'Lampu Jalan', 'lamp', 'PJU mati, area gelap', 2),
  ('drainase-banjir', 'Drainase & Banjir', 'drain', 'Selokan tersumbat, genangan rutin', 3),
  ('sampah', 'Sampah', 'trash', 'TPS liar, sampah tidak terangkut', 4),
  ('air-bersih', 'Air Bersih', 'water', 'Air keruh/mati, pipa bocor', 5),
  ('transportasi', 'Transportasi', 'bus', 'Halte rusak, rambu hilang', 6),
  ('ruang-publik', 'Taman & Ruang Publik', 'park', 'Taman rusak, fasilitas umum terbengkalai', 7),
  ('layanan-publik', 'Sekolah & Kesehatan', 'clinic', 'Fasilitas sekolah/puskesmas bermasalah', 8),
  ('lainnya', 'Lainnya', 'other', 'Di luar kategori di atas', 9)
ON CONFLICT (slug) DO UPDATE
SET
  name = EXCLUDED.name,
  icon = EXCLUDED.icon,
  examples = EXCLUDED.examples,
  sort_order = EXCLUDED.sort_order;
