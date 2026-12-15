import { calculateUrgencyScore, type CategorySlug, type ReportStatus } from './constants';

export interface SampleReport {
  id: string;
  title: string;
  body: string;
  categorySlug: CategorySlug;
  categoryName: string;
  regionSlug: string;
  regionDisplayName: string;
  locationLabel: string;
  status: ReportStatus;
  votes: number;
  commentsCount: number;
  ageLabel: string;
  ageDays: number;
  hasPhoto: boolean;
  isSeed: true;
  authorLabel: string;
}

export const SAMPLE_REPORTS: readonly SampleReport[] = [
  {
    id: 'contoh-1',
    title: 'Jalan berlubang sedalam ±15 cm di jalur lambat dekat persimpangan buah batu',
    body: 'Lubang melebar sejak hujan dua minggu terakhir dan sering membuat pengendara motor mengerem mendadak pada malam hari karena genangan menutupi tepi lubang.',
    categorySlug: 'jalan-trotoar',
    categoryName: 'Jalan & Trotoar',
    regionSlug: 'kota-bandung',
    regionDisplayName: 'Kota Bandung',
    locationLabel: 'Kec. Buahbatu · Jalur arteri selatan',
    status: 'terverifikasi',
    votes: 48,
    commentsCount: 14,
    ageLabel: '2 hari lalu',
    ageDays: 2,
    hasPhoto: true,
    isSeed: true,
    authorLabel: 'raka.bandung',
  },
  {
    id: 'contoh-2',
    title: 'Enam tiang lampu PJU mati total sepanjang akses menuju terminal',
    body: 'Sudah gelap selama lima malam berturut-turut sehingga pejalan kaki dan angkutan umum kesulitan melihat pembatas jalan di tikungan.',
    categorySlug: 'lampu-jalan',
    categoryName: 'Lampu Jalan',
    regionSlug: 'kota-bekasi',
    regionDisplayName: 'Kota Bekasi',
    locationLabel: 'Kec. Bekasi Timur · Akses jalan utama',
    status: 'ditangani',
    votes: 31,
    commentsCount: 8,
    ageLabel: '5 hari lalu',
    ageDays: 5,
    hasPhoto: true,
    isSeed: true,
    authorLabel: 'siti.bekasi',
  },
  {
    id: 'contoh-3',
    title: 'Saluran drainase tersumbat endapan dan sampah plastik menimbulkan genangan rutin',
    body: 'Setiap hujan deras di atas 30 menit, air meluap setinggi mata kaki ke bahu jalan dan menghambat akses keluar masuk warga.',
    categorySlug: 'drainase-banjir',
    categoryName: 'Drainase & Banjir',
    regionSlug: 'kab-bandung',
    regionDisplayName: 'Kab. Bandung',
    locationLabel: 'Kec. Dayeuhkolot · Jalan penghubung',
    status: 'baru',
    votes: 24,
    commentsCount: 6,
    ageLabel: '1 hari lalu',
    ageDays: 1,
    hasPhoto: false,
    isSeed: true,
    authorLabel: 'warga.dayeuh',
  },
  {
    id: 'contoh-4',
    title: 'Atap halte bus koridor utara bocor dan bangku tunggu patah satu sisi',
    body: 'Penumpang yang menunggu di jam berangkat kerja terpaksa berdiri di tepi jalan saat hujan karena area teduh tidak memadai.',
    categorySlug: 'transportasi',
    categoryName: 'Transportasi',
    regionSlug: 'kab-bogor',
    regionDisplayName: 'Kab. Bogor',
    locationLabel: 'Kec. Cibinong · Halte jalur utama',
    status: 'selesai',
    votes: 19,
    commentsCount: 5,
    ageLabel: '12 hari lalu',
    ageDays: 12,
    hasPhoto: true,
    isSeed: true,
    authorLabel: 'andi.bogor',
  },
  {
    id: 'contoh-5',
    title: 'Pipa distribusi air bersih bocor di trotoar dan menggerus permukaan paving',
    body: 'Kebocoran terlihat mengalir terus sejak pagi dan tekanan air di beberapa rumah sekitar ikut menurun.',
    categorySlug: 'air-bersih',
    categoryName: 'Air Bersih',
    regionSlug: 'kab-garut',
    regionDisplayName: 'Kab. Garut',
    locationLabel: 'Kec. Tarogong Kidul · Trotoar simpang',
    status: 'terverifikasi',
    votes: 14,
    commentsCount: 3,
    ageLabel: '4 hari lalu',
    ageDays: 4,
    hasPhoto: true,
    isSeed: true,
    authorLabel: 'dewi.garut',
  },
];

export function getSampleUrgency(report: SampleReport): number {
  return calculateUrgencyScore({
    votes: report.votes,
    ageDays: report.ageDays,
    status: report.status,
    hasPhoto: report.hasPhoto,
  });
}

export interface SampleRegionStat {
  regionSlug: string;
  regionDisplayName: string;
  totalReports: number;
  activeReports: number;
  resolvedReports: number;
  dominantCategory: string | null;
}

export const SAMPLE_REGION_STATS: readonly SampleRegionStat[] = [
  {
    regionSlug: 'kota-bandung',
    regionDisplayName: 'Kota Bandung',
    totalReports: 12,
    activeReports: 9,
    resolvedReports: 3,
    dominantCategory: 'Jalan & Trotoar',
  },
  {
    regionSlug: 'kota-bekasi',
    regionDisplayName: 'Kota Bekasi',
    totalReports: 8,
    activeReports: 6,
    resolvedReports: 2,
    dominantCategory: 'Lampu Jalan',
  },
  {
    regionSlug: 'kab-bandung',
    regionDisplayName: 'Kab. Bandung',
    totalReports: 6,
    activeReports: 5,
    resolvedReports: 1,
    dominantCategory: 'Drainase & Banjir',
  },
  {
    regionSlug: 'kab-bogor',
    regionDisplayName: 'Kab. Bogor',
    totalReports: 3,
    activeReports: 1,
    resolvedReports: 2,
    dominantCategory: 'Transportasi',
  },
  {
    regionSlug: 'kab-garut',
    regionDisplayName: 'Kab. Garut',
    totalReports: 2,
    activeReports: 2,
    resolvedReports: 0,
    dominantCategory: 'Air Bersih',
  },
  {
    regionSlug: 'kab-cirebon',
    regionDisplayName: 'Kab. Cirebon',
    totalReports: 0,
    activeReports: 0,
    resolvedReports: 0,
    dominantCategory: null,
  },
] as const;
