export type RegionType = 'kabupaten' | 'kota';

export interface RegionOption {
  slug: string;
  name: string;
  displayName: string;
  type: RegionType;
  tileX: number;
  tileY: number;
}

export type CategorySlug =
  | 'jalan-trotoar'
  | 'lampu-jalan'
  | 'drainase-banjir'
  | 'sampah'
  | 'air-bersih'
  | 'transportasi'
  | 'ruang-publik'
  | 'layanan-publik'
  | 'lainnya';

export interface CategoryOption {
  slug: CategorySlug;
  name: string;
  examples: string;
}

export type ReportStatus = 'baru' | 'terverifikasi' | 'ditangani' | 'selesai' | 'disembunyikan';

export const STATUS_LABELS: Record<ReportStatus, string> = {
  baru: 'Baru',
  terverifikasi: 'Terverifikasi',
  ditangani: 'Ditangani',
  selesai: 'Selesai (klaim komunitas)',
  disembunyikan: 'Disembunyikan',
};

export const STATUS_SHORT_LABELS: Record<ReportStatus, string> = {
  baru: 'Baru',
  terverifikasi: 'Terverifikasi',
  ditangani: 'Ditangani',
  selesai: 'Selesai',
  disembunyikan: 'Disembunyikan',
};

export const WEST_JAVA_REGIONS: readonly RegionOption[] = [
  // 18 Kabupaten
  {
    slug: 'kab-bandung',
    name: 'Bandung',
    displayName: 'Kab. Bandung',
    type: 'kabupaten',
    tileX: 3,
    tileY: 3,
  },
  {
    slug: 'kab-bandung-barat',
    name: 'Bandung Barat',
    displayName: 'Kab. Bandung Barat',
    type: 'kabupaten',
    tileX: 2,
    tileY: 2,
  },
  {
    slug: 'kab-bekasi',
    name: 'Bekasi',
    displayName: 'Kab. Bekasi',
    type: 'kabupaten',
    tileX: 1,
    tileY: 0,
  },
  {
    slug: 'kab-bogor',
    name: 'Bogor',
    displayName: 'Kab. Bogor',
    type: 'kabupaten',
    tileX: 0,
    tileY: 1,
  },
  {
    slug: 'kab-ciamis',
    name: 'Ciamis',
    displayName: 'Kab. Ciamis',
    type: 'kabupaten',
    tileX: 6,
    tileY: 3,
  },
  {
    slug: 'kab-cianjur',
    name: 'Cianjur',
    displayName: 'Kab. Cianjur',
    type: 'kabupaten',
    tileX: 1,
    tileY: 2,
  },
  {
    slug: 'kab-cirebon',
    name: 'Cirebon',
    displayName: 'Kab. Cirebon',
    type: 'kabupaten',
    tileX: 6,
    tileY: 1,
  },
  {
    slug: 'kab-garut',
    name: 'Garut',
    displayName: 'Kab. Garut',
    type: 'kabupaten',
    tileX: 3,
    tileY: 4,
  },
  {
    slug: 'kab-indramayu',
    name: 'Indramayu',
    displayName: 'Kab. Indramayu',
    type: 'kabupaten',
    tileX: 5,
    tileY: 0,
  },
  {
    slug: 'kab-karawang',
    name: 'Karawang',
    displayName: 'Kab. Karawang',
    type: 'kabupaten',
    tileX: 2,
    tileY: 0,
  },
  {
    slug: 'kab-kuningan',
    name: 'Kuningan',
    displayName: 'Kab. Kuningan',
    type: 'kabupaten',
    tileX: 6,
    tileY: 2,
  },
  {
    slug: 'kab-majalengka',
    name: 'Majalengka',
    displayName: 'Kab. Majalengka',
    type: 'kabupaten',
    tileX: 5,
    tileY: 2,
  },
  {
    slug: 'kab-pangandaran',
    name: 'Pangandaran',
    displayName: 'Kab. Pangandaran',
    type: 'kabupaten',
    tileX: 6,
    tileY: 4,
  },
  {
    slug: 'kab-purwakarta',
    name: 'Purwakarta',
    displayName: 'Kab. Purwakarta',
    type: 'kabupaten',
    tileX: 2,
    tileY: 1,
  },
  {
    slug: 'kab-subang',
    name: 'Subang',
    displayName: 'Kab. Subang',
    type: 'kabupaten',
    tileX: 3,
    tileY: 0,
  },
  {
    slug: 'kab-sukabumi',
    name: 'Sukabumi',
    displayName: 'Kab. Sukabumi',
    type: 'kabupaten',
    tileX: 0,
    tileY: 3,
  },
  {
    slug: 'kab-sumedang',
    name: 'Sumedang',
    displayName: 'Kab. Sumedang',
    type: 'kabupaten',
    tileX: 4,
    tileY: 1,
  },
  {
    slug: 'kab-tasikmalaya',
    name: 'Tasikmalaya',
    displayName: 'Kab. Tasikmalaya',
    type: 'kabupaten',
    tileX: 4,
    tileY: 4,
  },

  // 9 Kota
  {
    slug: 'kota-bandung',
    name: 'Bandung',
    displayName: 'Kota Bandung',
    type: 'kota',
    tileX: 3,
    tileY: 2,
  },
  {
    slug: 'kota-banjar',
    name: 'Banjar',
    displayName: 'Kota Banjar',
    type: 'kota',
    tileX: 7,
    tileY: 3,
  },
  {
    slug: 'kota-bekasi',
    name: 'Bekasi',
    displayName: 'Kota Bekasi',
    type: 'kota',
    tileX: 0,
    tileY: 0,
  },
  {
    slug: 'kota-bogor',
    name: 'Bogor',
    displayName: 'Kota Bogor',
    type: 'kota',
    tileX: 0,
    tileY: 2,
  },
  {
    slug: 'kota-cimahi',
    name: 'Cimahi',
    displayName: 'Kota Cimahi',
    type: 'kota',
    tileX: 2,
    tileY: 3,
  },
  {
    slug: 'kota-cirebon',
    name: 'Cirebon',
    displayName: 'Kota Cirebon',
    type: 'kota',
    tileX: 7,
    tileY: 1,
  },
  {
    slug: 'kota-depok',
    name: 'Depok',
    displayName: 'Kota Depok',
    type: 'kota',
    tileX: 1,
    tileY: 1,
  },
  {
    slug: 'kota-sukabumi',
    name: 'Sukabumi',
    displayName: 'Kota Sukabumi',
    type: 'kota',
    tileX: 1,
    tileY: 3,
  },
  {
    slug: 'kota-tasikmalaya',
    name: 'Tasikmalaya',
    displayName: 'Kota Tasikmalaya',
    type: 'kota',
    tileX: 5,
    tileY: 3,
  },
] as const;

export const FACILITY_CATEGORIES: readonly CategoryOption[] = [
  { slug: 'jalan-trotoar', name: 'Jalan & Trotoar', examples: 'Lubang, trotoar rusak/terhalang' },
  { slug: 'lampu-jalan', name: 'Lampu Jalan', examples: 'PJU mati, area gelap' },
  {
    slug: 'drainase-banjir',
    name: 'Drainase & Banjir',
    examples: 'Selokan tersumbat, genangan rutin',
  },
  { slug: 'sampah', name: 'Sampah', examples: 'TPS liar, sampah tidak terangkut' },
  { slug: 'air-bersih', name: 'Air Bersih', examples: 'Air keruh/mati, pipa bocor' },
  { slug: 'transportasi', name: 'Transportasi', examples: 'Halte rusak, rambu hilang' },
  {
    slug: 'ruang-publik',
    name: 'Taman & Ruang Publik',
    examples: 'Taman rusak, fasilitas umum terbengkalai',
  },
  {
    slug: 'layanan-publik',
    name: 'Sekolah & Kesehatan',
    examples: 'Fasilitas sekolah/puskesmas bermasalah',
  },
  { slug: 'lainnya', name: 'Lainnya', examples: 'Di luar kategori di atas' },
] as const;

export function calculateUrgencyScore(params: {
  votes: number;
  ageDays: number;
  status: ReportStatus;
  hasPhoto: boolean;
}): number {
  const { votes, ageDays, status, hasPhoto } = params;
  return (
    Math.log1p(Math.max(0, votes)) * 2 +
    Math.min(Math.max(0, ageDays), 30) / 10 +
    (status === 'terverifikasi' ? 1 : 0) +
    (hasPhoto ? 0.5 : 0)
  );
}
