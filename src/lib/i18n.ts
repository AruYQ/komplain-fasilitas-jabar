import type { CategorySlug, ReportStatus } from './constants';

export type Locale = 'id' | 'en';

export const DEFAULT_LOCALE: Locale = 'id';
export const LOCALE_STORAGE_KEY = 'kfj-lang';

export function isLocale(value: unknown): value is Locale {
  return value === 'id' || value === 'en';
}

export interface Dictionary {
  appName: string;
  appTagline: string;
  scopeBadge: string;
  nav: {
    home: string;
    map: string;
    stats: string;
    report: string;
    moderation: string;
    rules: string;
    settings: string;
    searchPlaceholder: string;
    createReportCta: string;
    myRegions: string;
    allRegions: string;
    categories: string;
    filterRegionsPlaceholder: string;
    noPinnedRegions: string;
    pinRegion: string;
    unpinRegion: string;
    openMenu: string;
    closeMenu: string;
  };
  theme: {
    light: string;
    dark: string;
    switchToDark: string;
    switchToLight: string;
  };
  auth: {
    signIn: string;
    signOut: string;
    guestMode: string;
    dummyBadge: string;
    dummyTitle: string;
    dummySubtitle: string;
    googleButton: string;
    googlePendingNote: string;
    activeLabel: string;
    chooseLabel: string;
    loginRequiredVote: string;
    loginRequiredComment: string;
    loginRequiredReport: string;
    openSettings: string;
  };
  feed: {
    sortTrending: string;
    sortNewest: string;
    sortSupported: string;
    statusAll: string;
    statusActive: string;
    densityCard: string;
    densityCompact: string;
    includeSeed: string;
    hideSeed: string;
    seedBadge: string;
    upvoteLabel: string;
    upvotedLabel: string;
    commentsUnit: string;
    share: string;
    shareCopied: string;
    flagContent: string;
    emptyTitle: string;
    emptyDescription: string;
    resetFilters: string;
    collectiveSupport: (n: number) => string;
    loadMore: string;
    allLoaded: string;
    resultsCount: (n: number) => string;
    offlineBanner: string;
  };
  status: Record<ReportStatus, string>;
  statusHonestNote: string;
  categories: Record<CategorySlug, string>;
  reportForm: {
    pageTitle: string;
    pageSubtitle: string;
    privacyTitle: string;
    privacyBody: string;
    draftRecovered: string;
    draftSaved: string;
    discardDraft: string;
    duplicateTitle: string;
    duplicateHint: string;
    duplicateAction: string;
    fieldTitle: string;
    fieldTitlePlaceholder: string;
    fieldRegion: string;
    fieldCategory: string;
    fieldDistrict: string;
    fieldDistrictPlaceholder: string;
    fieldLocation: string;
    fieldLocationPlaceholder: string;
    fieldLocationHint: string;
    fieldBody: string;
    fieldBodyPlaceholder: string;
    fieldPhotos: string;
    fieldPhotosHint: string;
    uploadingPhoto: string;
    removePhoto: string;
    submitButton: string;
    submittingButton: string;
    mustSignInHint: string;
  };
  detail: {
    backToFeed: string;
    statusTimeline: string;
    beforeAfterTitle: string;
    beforePhoto: string;
    afterPhoto: string;
    additionalPhotos: string;
    commentsTitle: string;
    commentPlaceholder: string;
    replyPlaceholder: string;
    replyButton: string;
    sendComment: string;
    collapseThread: string;
    expandThread: string;
    noComments: string;
    flagTitle: string;
    flagPlaceholder: string;
    flagSubmit: string;
    modQuickBox: string;
  };
  map: {
    pageTitle: string;
    pageSubtitle: string;
    miniTitle: string;
    viewFullMap: string;
    noDataLabel: string;
    activeReports: string;
    totalReports: string;
    resolutionLabel: string;
    dominantCategory: string;
    clickToFilter: string;
    rankingTitle: string;
    rankingHint: string;
    legendLow: string;
    legendHigh: string;
    legendEmpty: string;
    includeSeedToggle: string;
  };
  stats: {
    pageTitle: string;
    pageSubtitle: string;
    biasNoticeTitle: string;
    biasNoticeBody: string;
    realDataOnlyNote: string;
    kpiTotal: string;
    kpiActive: string;
    kpiResolved: string;
    kpiRate: string;
    rankingRegions: string;
    categoryDistribution: string;
    trend30d: string;
    trendHint: string;
    medianDays: string;
    notEnoughData: string;
    smallSampleNote: string;
    noRealReportsYet: string;
    noRealReportsCta: string;
  };
  moderation: {
    pageTitle: string;
    pageSubtitle: string;
    accessDeniedTitle: string;
    accessDeniedBody: string;
    tabQueue: string;
    tabFlags: string;
    tabHidden: string;
    changeStatus: string;
    proofPhotoRequired: string;
    noteLabel: string;
    saveStatus: string;
    hideReasonPrompt: string;
    dismissFlag: string;
    markReviewed: string;
  };
  settings: {
    pageTitle: string;
    pageSubtitle: string;
    accountSection: string;
    googleSectionTitle: string;
    googleSectionDesc: string;
    googleStatusReady: string;
    dummySectionTitle: string;
    dummySectionDesc: string;
    appearanceSection: string;
    languageLabel: string;
    themeLabel: string;
    densityLabel: string;
    seedVisibilityLabel: string;
    homeRegionLabel: string;
    pinnedRegionsTitle: string;
    savedToast: string;
  };
  rules: {
    pageTitle: string;
    pageSubtitle: string;
    sidebarTitle: string;
    items: readonly { title: string; body: string }[];
  };
  errors: {
    genericTitle: string;
    genericBody: string;
    retry: string;
  };
}

export const DICTIONARIES: Record<Locale, Dictionary> = {
  id: {
    appName: 'Komplain Jabar',
    appTagline: 'Forum Laporan Fasilitas Publik Jawa Barat',
    scopeBadge: '27 Kab/Kota Jawa Barat',
    nav: {
      home: 'Beranda',
      map: 'Peta 3D',
      stats: 'Statistik',
      report: 'Lapor',
      moderation: 'Moderasi',
      rules: 'Aturan & Privasi',
      settings: 'Pengaturan',
      searchPlaceholder: 'Cari laporan, lokasi, atau daerah... (tekan /)',
      createReportCta: 'Buat Laporan',
      myRegions: 'Wilayah Saya',
      allRegions: '27 Kab/Kota Jabar',
      categories: 'Kategori Fasilitas',
      filterRegionsPlaceholder: 'Saring kab/kota...',
      noPinnedRegions: 'Belum ada wilayah dipantau. Klik ikon pin di daftar 27 daerah.',
      pinRegion: 'Pantau wilayah ini',
      unpinRegion: 'Berhenti pantau',
      openMenu: 'Buka menu navigasi',
      closeMenu: 'Tutup menu navigasi',
    },
    theme: {
      light: 'Terang',
      dark: 'Gelap',
      switchToDark: 'Ganti ke tema gelap',
      switchToLight: 'Ganti ke tema terang',
    },
    auth: {
      signIn: 'Masuk',
      signOut: 'Keluar',
      guestMode: 'Mode Pembaca',
      dummyBadge: 'Mode Dummy Sementara',
      dummyTitle: 'Masuk / Ganti Akun',
      dummySubtitle:
        'Login produksi akan menggunakan Google OAuth (Supabase). Selama tahap demo, pilih akun dummy di bawah untuk menguji alur warga atau moderator.',
      googleButton: 'Lanjutkan dengan Google (Segera Aktif)',
      googlePendingNote:
        'Aktif otomatis setelah kredensial Google OAuth Supabase dipasang di .env.local.',
      activeLabel: 'Aktif',
      chooseLabel: 'Pilih',
      loginRequiredVote: 'Masuk terlebih dahulu untuk menguatkan laporan.',
      loginRequiredComment: 'Masuk terlebih dahulu untuk menulis komentar.',
      loginRequiredReport: 'Masuk terlebih dahulu untuk membuat laporan baru.',
      openSettings: 'Pengaturan Akun',
    },
    feed: {
      sortTrending: 'Trending',
      sortNewest: 'Terbaru',
      sortSupported: 'Paling didukung',
      statusAll: 'Semua status',
      statusActive: 'Aktif saja',
      densityCard: 'Kartu',
      densityCompact: 'Ringkas',
      includeSeed: 'Tampilkan contoh',
      hideSeed: 'Sembunyikan contoh',
      seedBadge: 'Contoh',
      upvoteLabel: 'Kuatkan',
      upvotedLabel: 'Dikuatkan',
      commentsUnit: 'komentar',
      share: 'Bagikan',
      shareCopied: 'Tautan laporan disalin.',
      flagContent: 'Laporkan',
      emptyTitle: 'Belum ada laporan yang cocok',
      emptyDescription:
        'Coba ubah filter atau kata kunci, atau jadilah warga pertama yang melaporkan fasilitas rusak di daerah ini.',
      resetFilters: 'Reset filter',
      collectiveSupport: (n) =>
        n === 0 ? 'Belum ada dukungan warga' : `${n} warga juga mengalami masalah ini`,
      loadMore: 'Muat laporan lainnya',
      allLoaded: 'Semua laporan telah ditampilkan.',
      resultsCount: (n) => `${n} laporan`,
      offlineBanner:
        'Koneksi internet terputus. Perubahan akan menunggu hingga tersambung kembali.',
    },
    status: {
      baru: 'Baru',
      terverifikasi: 'Terverifikasi',
      ditangani: 'Ditangani',
      selesai: 'Selesai',
      disembunyikan: 'Disembunyikan',
    },
    statusHonestNote:
      'Status "Selesai" adalah klaim komunitas/moderator berdasarkan bukti foto sesudah, bukan pernyataan resmi instansi pemerintah.',
    categories: {
      'jalan-trotoar': 'Jalan & Trotoar',
      'lampu-jalan': 'Lampu Jalan',
      'drainase-banjir': 'Drainase & Banjir',
      sampah: 'Sampah',
      'air-bersih': 'Air Bersih',
      transportasi: 'Transportasi',
      'ruang-publik': 'Taman & Ruang Publik',
      'layanan-publik': 'Sekolah & Kesehatan',
      lainnya: 'Lainnya',
    },
    reportForm: {
      pageTitle: 'Buat Laporan Fasilitas Publik',
      pageSubtitle:
        'Laporkan kerusakan fasilitas di 27 kabupaten/kota Jawa Barat agar warga sekitar bisa menguatkan dan memantau penanganannya.',
      privacyTitle: 'Pengingat Privasi & Keselamatan',
      privacyBody:
        'Jangan tulis alamat rumah persis, nomor HP, atau data pribadi orang lain. Samarkan wajah dan plat nomor pada foto — metadata EXIF/GPS otomatis dihapus di server.',
      draftRecovered: 'Draft ketikan sebelumnya dipulihkan otomatis dari perangkat ini.',
      draftSaved: 'Draft tersimpan otomatis',
      discardDraft: 'Hapus draft',
      duplicateTitle: 'Laporan serupa ditemukan di daerah ini',
      duplicateHint:
        'Jika masalahnya sama, menguatkan laporan yang sudah ada membuat skor urgensi naik lebih cepat daripada membuat duplikat:',
      duplicateAction: 'Lihat & kuatkan',
      fieldTitle: 'Judul laporan',
      fieldTitlePlaceholder: 'Contoh: Jalan berlubang ±15 cm di jalur lambat persimpangan utama',
      fieldRegion: 'Kabupaten / Kota (Jawa Barat)',
      fieldCategory: 'Kategori fasilitas',
      fieldDistrict: 'Kecamatan (opsional)',
      fieldDistrictPlaceholder: 'Contoh: Buahbatu',
      fieldLocation: 'Patokan lokasi kasar (opsional)',
      fieldLocationPlaceholder: 'Contoh: Dekat halte arteri selatan (tanpa nomor rumah)',
      fieldLocationHint:
        'Gunakan patokan publik agar mudah ditemukan tanpa membuka alamat pribadi.',
      fieldBody: 'Deskripsi kondisi & dampaknya bagi warga',
      fieldBodyPlaceholder:
        'Jelaskan kondisi kerusakan, sudah berapa lama terjadi, dan bahaya atau kendala yang dialami warga...',
      fieldPhotos: 'Foto bukti awal (opsional, maks. 3 foto, maks. 5 MB/foto)',
      fieldPhotosHint: 'Format JPEG, PNG, atau WebP. Metadata EXIF/GPS dihapus otomatis di server.',
      uploadingPhoto: 'Memproses & menghapus EXIF...',
      removePhoto: 'Hapus foto',
      submitButton: 'Terbitkan Laporan',
      submittingButton: 'Menerbitkan...',
      mustSignInHint:
        'Pilih akun dummy terlebih dahulu di kanan atas agar dapat menerbitkan laporan.',
    },
    detail: {
      backToFeed: 'Kembali ke Beranda',
      statusTimeline: 'Linimasa Status',
      beforeAfterTitle: 'Bukti Foto Sebelum & Sesudah',
      beforePhoto: 'Foto Awal',
      afterPhoto: 'Bukti Selesai',
      additionalPhotos: 'Foto Susulan',
      commentsTitle: 'Diskusi Warga',
      commentPlaceholder: 'Tambahkan informasi lapangan atau konfirmasi kondisi terkini...',
      replyPlaceholder: 'Tulis balasan untuk komentar ini...',
      replyButton: 'Balas',
      sendComment: 'Kirim Komentar',
      collapseThread: 'Lipat ulir',
      expandThread: 'Buka ulir',
      noComments: 'Belum ada komentar warga. Mulai diskusi dengan info kondisi terbaru.',
      flagTitle: 'Laporkan Konten Bermasalah',
      flagPlaceholder:
        'Jelaskan alasan (spam, data pribadi/doxxing, bukan fasilitas publik, dll.)...',
      flagSubmit: 'Kirim ke Antrean Moderasi',
      modQuickBox: 'Aksi Cepat Moderator',
    },
    map: {
      pageTitle: 'Peta Tile 3D Jawa Barat (27 Kab/Kota)',
      pageSubtitle:
        'Khusus 18 kabupaten dan 9 kota di Jawa Barat. Tinggi balok menunjukkan laporan aktif, intensitas warna oranye-merah menunjukkan urgensi, dan daerah kosong tampil netral.',
      miniTitle: 'Peta 3D Jawa Barat',
      viewFullMap: 'Buka peta penuh',
      noDataLabel: 'Belum ada data',
      activeReports: 'Laporan aktif',
      totalReports: 'Total laporan',
      resolutionLabel: 'Penyelesaian',
      dominantCategory: 'Kategori dominan',
      clickToFilter: 'Klik balok untuk buka feed daerah',
      rankingTitle: 'Peringkat 27 Kab/Kota (Aksesibel)',
      rankingHint: 'Pilih wilayah lewat keyboard atau klik untuk langsung menyaring laporan.',
      legendLow: 'Urgensi rendah',
      legendHigh: 'Urgensi tinggi',
      legendEmpty: 'Belum ada data',
      includeSeedToggle: 'Sertakan data contoh di peta',
    },
    stats: {
      pageTitle: 'Statistik Daerah Jawa Barat',
      pageSubtitle:
        'Seluruh angka dihitung langsung dari data laporan nyata warga. Data contoh (is_seed) dan laporan tersembunyi dikeluarkan otomatis dari statistik publik.',
      biasNoticeTitle: 'Kejujuran Statistik & Bias Partisipasi',
      biasNoticeBody:
        'Angka pada halaman ini mencerminkan laporan warga yang masuk ke platform, bukan sensus menyeluruh kerusakan fasilitas di seluruh Jawa Barat. Daerah tanpa laporan bukan berarti tanpa kerusakan.',
      realDataOnlyNote: 'Hanya menghitung laporan warga nyata (is_seed = false).',
      kpiTotal: 'Total laporan nyata',
      kpiActive: 'Sedang aktif',
      kpiResolved: 'Selesai berbukti',
      kpiRate: 'Tingkat selesai',
      rankingRegions: 'Indikator 27 Kabupaten/Kota',
      categoryDistribution: 'Distribusi 9 Kategori Fasilitas',
      trend30d: 'Tren Laporan 30 Hari Terakhir',
      trendHint: 'Jumlah laporan nyata masuk per rentang waktu 30 hari terakhir.',
      medianDays: 'Median selesai',
      notEnoughData: 'Data belum cukup',
      smallSampleNote: 'Sampel < 5 ditampilkan sebagai rasio mentah, bukan persentase.',
      noRealReportsYet:
        'Belum ada laporan warga nyata yang masuk. Buat laporan pertama di /lapor untuk langsung melihat statistik nyata terbentuk secara live.',
      noRealReportsCta: 'Buat Laporan Nyata Pertama',
    },
    moderation: {
      pageTitle: 'Panel Moderasi',
      pageSubtitle:
        'Tinjau laporan masuk, perbarui status dengan foto bukti selesai, sembunyikan spam beralasan audit, dan kelola antrean aduan konten.',
      accessDeniedTitle: 'Akses Khusus Moderator',
      accessDeniedBody:
        'Halaman ini hanya dapat dibuka oleh akun dengan peran moderator atau admin. Untuk pengujian mode dummy, ganti akun ke "Moderator Jabar".',
      tabQueue: 'Antrean Laporan',
      tabFlags: 'Aduan Konten',
      tabHidden: 'Disembunyikan',
      changeStatus: 'Ubah status',
      proofPhotoRequired: 'Wajib unggah foto bukti sesudah untuk status Selesai.',
      noteLabel: 'Catatan riwayat status',
      saveStatus: 'Simpan Perubahan',
      hideReasonPrompt: 'Alasan penyembunyian (wajib untuk audit)',
      dismissFlag: 'Abaikan',
      markReviewed: 'Tandai Ditinjau',
    },
    settings: {
      pageTitle: 'Pengaturan Akun & Preferensi',
      pageSubtitle:
        'Atur bahasa antarmuka, tema tampilan, kepadatan feed, wilayah pantauan, dan akun aktif Anda.',
      accountSection: 'Akun & Autentikasi',
      googleSectionTitle: 'Login dengan Google (OAuth)',
      googleSectionDesc:
        'Autentikasi produksi menggunakan Google OAuth via Supabase Auth agar masuk cepat tanpa menyimpan kata sandi lokal.',
      googleStatusReady: 'Siap diaktifkan setelah kredensial Supabase dipasang di .env.local',
      dummySectionTitle: 'Akun Dummy Sementara (Pengembangan)',
      dummySectionDesc:
        'Gunakan persona simulasi berikut untuk menguji alur pelapor warga, dukungan vote, komentar, hingga panel moderator.',
      appearanceSection: 'Tampilan & Bahasa',
      languageLabel: 'Bahasa Antarmuka',
      themeLabel: 'Tema Warna',
      densityLabel: 'Kepadatan Feed',
      seedVisibilityLabel: 'Tampilkan laporan contoh ("Contoh") di feed',
      homeRegionLabel: 'Daerah domisili utama (Jawa Barat)',
      pinnedRegionsTitle: 'Wilayah yang Dipantau',
      savedToast: 'Pengaturan tersimpan di perangkat ini.',
    },
    rules: {
      pageTitle: 'Aturan Komunitas & Kebijakan Privasi',
      pageSubtitle:
        'Panduan sederhana agar ruang publik Jawa Barat tetap jujur, aman, dan berguna bagi semua warga.',
      sidebarTitle: 'Aturan Ringkas',
      items: [
        {
          title: '1. Khusus Fasilitas Publik Jawa Barat',
          body: 'Laporkan infrastruktur dan layanan umum di 27 kabupaten/kota Jawa Barat (jalan, PJU, drainase, sampah, air bersih, transportasi, taman, sekolah/puskesmas).',
        },
        {
          title: '2. Zero Data Pribadi & Anti-Doxxing',
          body: 'Dilarang mencantumkan KTP, nomor HP, alamat persis rumah pribadi, atau menyerang individu. Samarkan wajah dan plat nomor pada foto sebelum mengunggah.',
        },
        {
          title: '3. Penghapusan Metadata EXIF Otomatis',
          body: 'Seluruh foto yang diunggah diproses ulang di server untuk menghapus metadata EXIF/GPS sehingga lokasi persis perangkat pelapor tidak pernah tersimpan.',
        },
        {
          title: '4. Kejujuran Status "Selesai"',
          body: 'Status selesai selalu membutuhkan foto bukti sesudah dan merupakan klaim komunitas/moderator, bukan pernyataan resmi instansi. Bila diragukan, status dapat dikembalikan ke Ditangani dengan catatan terbuka.',
        },
        {
          title: '5. Anti Spam & Kuatkan Laporan Serupa',
          body: 'Gunakan tombol Kuatkan jika masalah yang sama sudah dilaporkan warga lain. Rate limit server diterapkan untuk mencegah banjir spam.',
        },
      ],
    },
    errors: {
      genericTitle: 'Bagian ini mengalami kendala sementara',
      genericBody: 'Komponen lain tetap aman digunakan. Silakan coba muat ulang bagian ini.',
      retry: 'Coba lagi',
    },
  },
  en: {
    appName: 'Komplain Jabar',
    appTagline: 'West Java Public Facility Issue Forum',
    scopeBadge: '27 West Java Regions',
    nav: {
      home: 'Home',
      map: '3D Map',
      stats: 'Statistics',
      report: 'Report',
      moderation: 'Moderation',
      rules: 'Rules & Privacy',
      settings: 'Settings',
      searchPlaceholder: 'Search reports, locations, or regions... (press /)',
      createReportCta: 'New Report',
      myRegions: 'My Regions',
      allRegions: '27 West Java Regions',
      categories: 'Facility Categories',
      filterRegionsPlaceholder: 'Filter regencies/cities...',
      noPinnedRegions: 'No pinned regions yet. Click the pin icon next to any of the 27 regions.',
      pinRegion: 'Pin this region',
      unpinRegion: 'Unpin region',
      openMenu: 'Open navigation menu',
      closeMenu: 'Close navigation menu',
    },
    theme: {
      light: 'Light',
      dark: 'Dark',
      switchToDark: 'Switch to dark theme',
      switchToLight: 'Switch to light theme',
    },
    auth: {
      signIn: 'Sign In',
      signOut: 'Sign Out',
      guestMode: 'Public Reader',
      dummyBadge: 'Temporary Dummy Auth',
      dummyTitle: 'Sign In / Switch Account',
      dummySubtitle:
        'Production login will use Google OAuth (Supabase). During development, pick a dummy persona below to test citizen or moderator flows.',
      googleButton: 'Continue with Google (Coming Soon)',
      googlePendingNote:
        'Activates automatically once Supabase Google OAuth env vars are configured.',
      activeLabel: 'Active',
      chooseLabel: 'Select',
      loginRequiredVote: 'Please sign in first to endorse this report.',
      loginRequiredComment: 'Please sign in first to post a comment.',
      loginRequiredReport: 'Please sign in first to submit a report.',
      openSettings: 'Account Settings',
    },
    feed: {
      sortTrending: 'Trending',
      sortNewest: 'Newest',
      sortSupported: 'Most Supported',
      statusAll: 'All statuses',
      statusActive: 'Active only',
      densityCard: 'Card',
      densityCompact: 'Compact',
      includeSeed: 'Show examples',
      hideSeed: 'Hide examples',
      seedBadge: 'Example',
      upvoteLabel: 'Endorse',
      upvotedLabel: 'Endorsed',
      commentsUnit: 'comments',
      share: 'Share',
      shareCopied: 'Report link copied to clipboard.',
      flagContent: 'Flag',
      emptyTitle: 'No matching reports found',
      emptyDescription:
        'Adjust your filters or search query, or be the first citizen to report a public facility issue in this region.',
      resetFilters: 'Reset filters',
      collectiveSupport: (n) =>
        n === 0 ? 'No citizen endorsements yet' : `${n} citizens also experience this issue`,
      loadMore: 'Load more reports',
      allLoaded: 'All reports loaded.',
      resultsCount: (n) => `${n} reports`,
      offlineBanner: 'You are currently offline. Actions will resume once reconnected.',
    },
    status: {
      baru: 'New',
      terverifikasi: 'Verified',
      ditangani: 'In Progress',
      selesai: 'Resolved',
      disembunyikan: 'Hidden',
    },
    statusHonestNote:
      '"Resolved" is a community/moderator claim backed by an after-photo proof, not an official government statement.',
    categories: {
      'jalan-trotoar': 'Roads & Sidewalks',
      'lampu-jalan': 'Street Lighting',
      'drainase-banjir': 'Drainage & Flooding',
      sampah: 'Waste & Sanitation',
      'air-bersih': 'Clean Water',
      transportasi: 'Public Transport',
      'ruang-publik': 'Parks & Public Spaces',
      'layanan-publik': 'Schools & Health Facilities',
      lainnya: 'Other',
    },
    reportForm: {
      pageTitle: 'Report a Public Facility Issue',
      pageSubtitle:
        'Document damaged public infrastructure across West Java’s 27 regencies and cities so neighbors can endorse and track resolution.',
      privacyTitle: 'Privacy & Safety Reminder',
      privacyBody:
        'Never include exact home addresses, phone numbers, or personal data. Blur faces and license plates — EXIF/GPS metadata is automatically stripped on the server.',
      draftRecovered: 'Restored your unsaved local draft from this device.',
      draftSaved: 'Draft autosaved',
      discardDraft: 'Discard draft',
      duplicateTitle: 'Similar active reports found in this region',
      duplicateHint:
        'If it is the same issue, endorsing an existing report boosts urgency faster than creating a duplicate:',
      duplicateAction: 'View & endorse',
      fieldTitle: 'Report title',
      fieldTitlePlaceholder: 'Example: Deep pothole (~15 cm) along the main junction slow lane',
      fieldRegion: 'Regency / City (West Java)',
      fieldCategory: 'Facility category',
      fieldDistrict: 'District / Kecamatan (optional)',
      fieldDistrictPlaceholder: 'Example: Buahbatu',
      fieldLocation: 'Approximate landmark (optional)',
      fieldLocationPlaceholder: 'Example: Near south arterial bus stop (no house number)',
      fieldLocationHint: 'Use a public landmark without exposing private residential addresses.',
      fieldBody: 'Condition description & community impact',
      fieldBodyPlaceholder:
        'Describe the damage, how long it has persisted, and how it affects nearby residents...',
      fieldPhotos: 'Initial photo evidence (optional, up to 3 photos, max 5 MB each)',
      fieldPhotosHint: 'JPEG, PNG, or WebP. Server strips all EXIF/GPS metadata automatically.',
      uploadingPhoto: 'Sanitizing & stripping EXIF...',
      removePhoto: 'Remove photo',
      submitButton: 'Publish Report',
      submittingButton: 'Publishing...',
      mustSignInHint: 'Select a temporary dummy account in the top-right menu before publishing.',
    },
    detail: {
      backToFeed: 'Back to Home',
      statusTimeline: 'Status Timeline',
      beforeAfterTitle: 'Before & After Photo Proof',
      beforePhoto: 'Initial Photo',
      afterPhoto: 'Resolution Proof',
      additionalPhotos: 'Follow-up Photos',
      commentsTitle: 'Community Discussion',
      commentPlaceholder: 'Share an on-site update or confirm current conditions...',
      replyPlaceholder: 'Write a reply to this comment...',
      replyButton: 'Reply',
      sendComment: 'Post Comment',
      collapseThread: 'Collapse thread',
      expandThread: 'Expand thread',
      noComments: 'No comments yet. Start the discussion with an on-the-ground update.',
      flagTitle: 'Flag Problematic Content',
      flagPlaceholder: 'Describe why (spam, personal data/doxxing, not a public facility, etc.)...',
      flagSubmit: 'Send to Moderation Queue',
      modQuickBox: 'Moderator Quick Actions',
    },
    map: {
      pageTitle: 'West Java 3D Isometric Tile Map (27 Regions)',
      pageSubtitle:
        'Covers West Java’s 18 regencies and 9 cities exclusively. Height = active reports, warm orange-red intensity = normalized urgency, neutral = no data yet.',
      miniTitle: 'West Java 3D Map',
      viewFullMap: 'Open full map',
      noDataLabel: 'No data yet',
      activeReports: 'Active reports',
      totalReports: 'Total reports',
      resolutionLabel: 'Resolution',
      dominantCategory: 'Dominant category',
      clickToFilter: 'Click a tile to open regional feed',
      rankingTitle: '27 Regions Ranking (Accessible)',
      rankingHint: 'Navigate via keyboard or click any region to filter its reports.',
      legendLow: 'Lower urgency',
      legendHigh: 'Higher urgency',
      legendEmpty: 'No data yet',
      includeSeedToggle: 'Include example data on map',
    },
    stats: {
      pageTitle: 'West Java Regional Statistics',
      pageSubtitle:
        'Every number is computed directly from real citizen reports. Example data (is_seed) and hidden reports are automatically excluded from public statistics.',
      biasNoticeTitle: 'Statistical Honesty & Participation Bias',
      biasNoticeBody:
        'Figures reflect citizen reports submitted to this platform, not a complete census of infrastructure damage across West Java. Regions with zero reports do not imply zero issues.',
      realDataOnlyNote: 'Counts real citizen reports only (is_seed = false).',
      kpiTotal: 'Total real reports',
      kpiActive: 'Currently active',
      kpiResolved: 'Resolved with proof',
      kpiRate: 'Resolution rate',
      rankingRegions: '27 Regencies & Cities Indicators',
      categoryDistribution: '9 Facility Categories Distribution',
      trend30d: 'Last 30 Days Report Trend',
      trendHint: 'Real citizen reports submitted over the last 30 days.',
      medianDays: 'Median resolution',
      notEnoughData: 'Insufficient data',
      smallSampleNote: 'Samples < 5 are shown as raw ratios rather than dramatic percentages.',
      noRealReportsYet:
        'No real citizen reports have been submitted yet. Publish the first report in /lapor to see live statistics build honestly.',
      noRealReportsCta: 'Submit First Real Report',
    },
    moderation: {
      pageTitle: 'Moderation Panel',
      pageSubtitle:
        'Review incoming reports, update statuses with resolution proof photos, hide spam with audit reasons, and triage flagged content.',
      accessDeniedTitle: 'Moderator Access Required',
      accessDeniedBody:
        'This panel is restricted to moderator or admin accounts. In dummy mode, switch your persona to "Moderator Jabar".',
      tabQueue: 'Report Queue',
      tabFlags: 'Flagged Content',
      tabHidden: 'Hidden',
      changeStatus: 'Update status',
      proofPhotoRequired: 'An after-photo proof is mandatory to mark a report as Resolved.',
      noteLabel: 'Status history note',
      saveStatus: 'Save Update',
      hideReasonPrompt: 'Reason for hiding (required for audit log)',
      dismissFlag: 'Dismiss',
      markReviewed: 'Mark Reviewed',
    },
    settings: {
      pageTitle: 'Account Settings & Preferences',
      pageSubtitle:
        'Manage interface language, theme, feed density, watched regions, and your active account.',
      accountSection: 'Account & Authentication',
      googleSectionTitle: 'Sign in with Google (OAuth)',
      googleSectionDesc:
        'Production authentication uses Google OAuth via Supabase Auth for passwordless, secure sign-in.',
      googleStatusReady: 'Ready to enable once Supabase credentials are added to .env.local',
      dummySectionTitle: 'Temporary Dummy Accounts (Development)',
      dummySectionDesc:
        'Use these simulated personas to test citizen reporting, voting, threaded comments, and moderation.',
      appearanceSection: 'Appearance & Language',
      languageLabel: 'Interface Language',
      themeLabel: 'Color Theme',
      densityLabel: 'Feed Density',
      seedVisibilityLabel: 'Show example ("Example") reports in feed',
      homeRegionLabel: 'Primary home region (West Java)',
      pinnedRegionsTitle: 'Pinned Regions',
      savedToast: 'Preferences saved on this device.',
    },
    rules: {
      pageTitle: 'Community Rules & Privacy Policy',
      pageSubtitle:
        'Clear guidelines keeping West Java’s public facility forum honest, safe, and helpful for all citizens.',
      sidebarTitle: 'Quick Rules',
      items: [
        {
          title: '1. West Java Public Facilities Only',
          body: 'Report public infrastructure and shared facilities across West Java’s 27 regencies and cities (roads, lighting, drainage, waste, water, transit, parks, schools/clinics).',
        },
        {
          title: '2. Zero Personal Data & Anti-Doxxing',
          body: 'Do not post ID numbers, phone numbers, exact private home addresses, or personal attacks. Blur faces and vehicle plates before uploading photos.',
        },
        {
          title: '3. Automatic Server-Side EXIF Removal',
          body: 'Every uploaded photo is re-encoded on the server to strip EXIF/GPS metadata so your device’s exact coordinates are never stored.',
        },
        {
          title: '4. Honest "Resolved" Status',
          body: 'Marking a report resolved requires after-photo proof and reflects a community/moderator claim, not an official agency sign-off. Disputed claims can be reopened to In Progress.',
        },
        {
          title: '5. Anti-Spam & Endorse Instead of Duplicating',
          body: 'Use the Endorse vote pill if neighbors have already reported the same issue. Server rate limits protect the feed from spam floods.',
        },
      ],
    },
    errors: {
      genericTitle: 'This section encountered a temporary issue',
      genericBody: 'The rest of the page remains unaffected. Please retry loading this section.',
      retry: 'Try again',
    },
  },
};

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}
