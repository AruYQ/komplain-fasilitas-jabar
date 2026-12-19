import type { CategorySlug, ReportStatus } from './constants';

export type Locale = 'id' | 'en';

export const DEFAULT_LOCALE: Locale = 'id';
export const LOCALE_STORAGE_KEY = 'kfj-lang';

export function isLocale(value: unknown): value is Locale {
  return value === 'id' || value === 'en';
}

/**
 * Stable machine-readable API error codes. The server keeps returning its
 * Indonesian `error` message (unchanged semantics); clients map `code` to
 * the active locale via `resolveApiErrorMessage` in `@/lib/api-error`.
 * Unknown codes (e.g. upstream provider codes) fall back safely there.
 */
export type ApiErrorCode =
  | 'request_failed'
  | 'invalid_payload'
  | 'payload_too_large'
  | 'rate_limited'
  | 'rate_limit_unavailable'
  | 'csrf_rejected'
  | 'unauthenticated'
  | 'session_expired'
  | 'account_mismatch'
  | 'account_not_found'
  | 'email_already_registered'
  | 'invalid_credentials'
  | 'email_invalid'
  | 'weak_password'
  | 'terms_required'
  | 'registration_failed'
  | 'otp_invalid'
  | 'reset_code_invalid'
  | 'otp_delivery_unavailable'
  | 'google_oauth_failed'
  | 'google_sandbox_disabled'
  | 'invalid_region'
  | 'search_failed'
  | 'stats_failed'
  | 'vote_login_required'
  | 'vote_failed'
  | 'comment_login_required'
  | 'comment_failed'
  | 'report_login_required'
  | 'report_create_failed'
  | 'report_load_failed'
  | 'report_not_found'
  | 'report_edit_login_required'
  | 'report_update_failed'
  | 'flag_login_required'
  | 'flag_failed'
  | 'rating_login_required'
  | 'rating_failed'
  | 'rating_load_failed'
  | 'upload_login_required'
  | 'upload_failed'
  | 'photo_invalid'
  | 'photo_required'
  | 'forbidden'
  | 'status_transition_invalid'
  | 'status_reason_required'
  | 'status_proof_required'
  | 'status_proof_not_allowed'
  | 'status_update_failed'
  | 'notifications_failed'
  | 'account_locked'
  | 'session_password_changed'
  | 'email_unverified'
  | 'credentials_required'
  | 'username_taken'
  | 'username_invalid'
  | 'username_reserved'
  | 'display_name_invalid'
  | 'region_invalid'
  | 'otp_attempts_exceeded'
  | 'otp_resend_cooldown';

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
    sessionExpired: string;
    loginRequiredNotifications: string;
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
    seedExample: string;
    edited: string;
    lockedResolved: string;
    lockedSeed: string;
    upvoteLabel: string;
    upvotedLabel: string;
    downvoteLabel: string;
    downvotedLabel: string;
    ownDownvoteBlocked: string;
    commentsUnit: string;
    share: string;
    shareCopied: string;
    shareTitle: string;
    shareWhatsApp: string;
    shareX: string;
    shareFacebook: string;
    shareTelegram: string;
    shareCopyLink: string;
    shareNative: string;
    shareDownloadPhoto: string;
    joinRegion: string;
    joinRegionShort: string;
    joinedRegion: string;
    communityHighlights: string;
    recentPosts: string;
    clearRecent: string;
    flagContent: string;
    emptyTitle: string;
    emptyDescription: string;
    resetFilters: string;
    collectiveSupport: (n: number) => string;
    loadMore: string;
    allLoaded: string;
    resultsCount: (n: number) => string;
    offlineBanner: string;
    emptyComboDescription: string;
    loadMoreError: string;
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
  reportEdit: {
    title: string;
    cancel: string;
    save: string;
    saving: string;
    success: string;
    invalid: string;
    sensitive: string;
    conflict: string;
    forbidden: string;
    limited: string;
    unavailable: string;
    photos: string;
    addPhoto: string;
    photoHint: string;
    photoResetNote: string;
    uploadingPhoto: string;
    uploadFailed: string;
    maxPhotos: string;
    photoPreview: string;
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
    hiddenComment: string;
    replyDepthLimit: string;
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
    seedPreviewNote: string;
    emptyRealNote: string;
    seedLoadError: string;
  };
  search: {
    recentTitle: string;
    popularTitle: string;
    regionsGroup: string;
    categoriesGroup: string;
    reportsGroup: string;
    profilesGroup: string;
    scopeLabel: string;
    scopeAll: string;
    scopeReports: string;
    scopeProfiles: string;
    scopeRegions: string;
    resultsTitle: string;
    resultsEmptyHint: string;
    profileReports: string;
    activeReports: string;
    clearRegionFilter: string;
    noResults: string;
    searchInRegion: string;
    clearHistory: string;
    viewAllResults: string;
    searchError: string;
    invalidRegion: string;
    errorTitle: string;
    errorBody: string;
    invalidRegionTitle: string;
    invalidRegionBody: string;
    searchAllRegions: string;
    totalResults: (n: number) => string;
    loadMoreError: string;
  };
  rating: {
    title: string;
    subtitle: string;
    yourRating: string;
    submitHint: string;
    savedToast: string;
    loginRequired: string;
    noRatingsYet: string;
    smallSample: string;
    includesSeedNote: string;
    votesCount: (n: number) => string;
    starLabel: (n: number) => string;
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
    previewSeedToggle: string;
    previewSeedActive: string;
    previewSeedSuffix: string;
    statusBreakdown: string;
    ratingCol: string;
    avgRatingKpi: string;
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
    unhide: string;
    moderationReason: string;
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
    codes: Record<ApiErrorCode, string>;
  };
  common: {
    cancel: string;
    close: string;
    save: string;
    saveChanges: string;
    delete: string;
    remove: string;
    clear: string;
    reset: string;
    hide: string;
    show: string;
    loading: string;
    retry: string;
    dismissNotification: string;
    loadingReports: string;
    loadingRegion: string;
    loadingReportForm: string;
    loadingSettings: string;
    loadingModeration: string;
    loadingMap: string;
    loadingStats: string;
    loadingAuth: string;
    termsAndConditions: string;
    privacyPolicy: string;
    communityRules: string;
    citizen: string;
    signedOut: string;
    notifications: string;
  };
}

export const DICTIONARIES: Record<Locale, Dictionary> = {
  id: {
    appName: 'Komplain Jabar',
    appTagline: 'Laporan Fasilitas Publik Jawa Barat',
    scopeBadge: '27 Kab/Kota',
    nav: {
      home: 'Beranda',
      map: 'Peta 3D',
      stats: 'Statistik',
      report: 'Lapor',
      moderation: 'Moderasi',
      rules: 'Aturan',
      settings: 'Pengaturan',
      searchPlaceholder: 'Cari laporan...',
      createReportCta: 'Lapor',
      myRegions: 'Wilayah Saya',
      allRegions: '27 Kab/Kota Jabar',
      categories: 'Kategori',
      filterRegionsPlaceholder: 'Cari daerah...',
      noPinnedRegions: 'Belum ada wilayah dipantau.',
      pinRegion: 'Pantau wilayah',
      unpinRegion: 'Hapus pantauan',
      openMenu: 'Buka menu',
      closeMenu: 'Tutup menu',
    },
    theme: {
      light: 'Terang',
      dark: 'Gelap',
      switchToDark: 'Tema gelap',
      switchToLight: 'Tema terang',
    },
    auth: {
      signIn: 'Masuk',
      signOut: 'Keluar',
      guestMode: 'Tamu',
      dummyBadge: 'Akun demo',
      dummyTitle: 'Masuk',
      dummySubtitle: 'Pilih akun demo untuk mencoba peran warga atau moderator.',
      googleButton: 'Lanjutkan dengan Google',
      googlePendingNote: 'Segera',
      activeLabel: 'Aktif',
      chooseLabel: 'Pilih',
      loginRequiredVote: 'Masuk untuk menguatkan laporan.',
      loginRequiredComment: 'Masuk untuk berkomentar.',
      loginRequiredReport: 'Masuk untuk membuat laporan.',
      openSettings: 'Pengaturan',
      sessionExpired: 'Sesi kamu berakhir. Masuk lagi untuk melanjutkan.',
      loginRequiredNotifications: 'Masuk untuk melihat notifikasi kamu.',
    },
    feed: {
      sortTrending: 'Trending',
      sortNewest: 'Terbaru',
      sortSupported: 'Terbanyak',
      statusAll: 'Semua',
      statusActive: 'Aktif',
      densityCard: 'Kartu',
      densityCompact: 'Ringkas',
      includeSeed: 'Tampilkan contoh',
      hideSeed: 'Sembunyikan contoh',
      seedBadge: 'Contoh',
      seedExample: 'Contoh',
      edited: 'diedit',
      lockedResolved: 'Laporan selesai: dukungan dan komentar dikunci.',
      lockedSeed: 'Laporan contoh: dukungan dan komentar dikunci.',
      upvoteLabel: 'Kuatkan',
      upvotedLabel: 'Dikuatkan',
      downvoteLabel: 'Turunkan',
      downvotedLabel: 'Diturunkan',
      ownDownvoteBlocked:
        'Penulis tidak bisa menurunkan suara laporannya sendiri. Cabut dukungan lewat tombol naik, atau edit/hapus laporan.',
      commentsUnit: 'komentar',
      share: 'Bagikan',
      shareCopied: 'Tautan disalin.',
      shareTitle: 'Bagikan laporan',
      shareWhatsApp: 'WhatsApp',
      shareX: 'X (Twitter)',
      shareFacebook: 'Facebook',
      shareTelegram: 'Telegram',
      shareCopyLink: 'Salin tautan',
      shareNative: 'Bagikan lainnya',
      shareDownloadPhoto: 'Unduh foto',
      joinRegion: 'Ikuti Wilayah',
      joinRegionShort: 'Ikuti',
      joinedRegion: 'Mengikuti',
      communityHighlights: 'Sorotan Komunitas',
      recentPosts: 'Terakhir Dilihat',
      clearRecent: 'Bersihkan',
      flagContent: 'Laporkan',
      emptyTitle: 'Belum ada laporan',
      emptyDescription: 'Ubah filter atau buat laporan pertama di daerah ini.',
      resetFilters: 'Reset filter',
      collectiveSupport: (n) => (n === 0 ? 'Belum ada dukungan' : `${n} warga ikut menguatkan`),
      loadMore: 'Muat lagi',
      allLoaded: 'Semua laporan ditampilkan.',
      resultsCount: (n) => `${n} laporan`,
      offlineBanner: 'Koneksi terputus. Menunggu tersambung kembali.',
      emptyComboDescription:
        'Tidak ada laporan yang cocok dengan kombinasi filter ini. Reset filter untuk melihat semuanya lagi.',
      loadMoreError: 'Gagal memuat laporan berikutnya.',
    },
    status: {
      baru: 'Baru',
      terverifikasi: 'Terverifikasi',
      ditangani: 'Ditangani',
      selesai: 'Selesai',
      disembunyikan: 'Disembunyikan',
    },
    statusHonestNote:
      'Status "Selesai" berdasarkan bukti foto warga/moderator, bukan konfirmasi resmi instansi.',
    categories: {
      'jalan-trotoar': 'Jalan & Trotoar',
      'lampu-jalan': 'Lampu Jalan',
      'drainase-banjir': 'Drainase & Banjir',
      sampah: 'Sampah',
      'air-bersih': 'Air Bersih',
      transportasi: 'Transportasi',
      'ruang-publik': 'Ruang Publik',
      'layanan-publik': 'Sekolah & Kesehatan',
      lainnya: 'Lainnya',
    },
    reportForm: {
      pageTitle: 'Buat Laporan',
      pageSubtitle: 'Laporkan kerusakan fasilitas publik di 27 kab/kota Jawa Barat.',
      privacyTitle: 'Privasi',
      privacyBody:
        'Hindari alamat persis, nomor HP, atau data pribadi. Metadata lokasi foto (EXIF) dihapus otomatis.',
      draftRecovered: 'Draft sebelumnya dipulihkan.',
      draftSaved: 'Draft tersimpan',
      discardDraft: 'Hapus draft',
      duplicateTitle: 'Laporan serupa ditemukan',
      duplicateHint: 'Kuatkan laporan yang sudah ada jika masalahnya sama:',
      duplicateAction: 'Lihat',
      fieldTitle: 'Judul',
      fieldTitlePlaceholder: 'Contoh: Jalan berlubang di jalur lambat persimpangan',
      fieldRegion: 'Kabupaten / Kota',
      fieldCategory: 'Kategori',
      fieldDistrict: 'Kecamatan (opsional)',
      fieldDistrictPlaceholder: 'Contoh: Buahbatu',
      fieldLocation: 'Patokan lokasi (opsional)',
      fieldLocationPlaceholder: 'Contoh: Dekat halte arteri selatan',
      fieldLocationHint: 'Gunakan patokan umum, bukan alamat rumah.',
      fieldBody: 'Deskripsi',
      fieldBodyPlaceholder: 'Jelaskan kondisi kerusakan dan dampaknya bagi warga...',
      fieldPhotos: 'Foto bukti (opsional, maks. 3)',
      fieldPhotosHint: 'JPEG/PNG/WebP maks. 5 MB. EXIF/GPS dihapus otomatis.',
      uploadingPhoto: 'Mengunggah...',
      removePhoto: 'Hapus',
      submitButton: 'Kirim Laporan',
      submittingButton: 'Mengirim...',
      mustSignInHint: 'Masuk terlebih dahulu untuk mengirim laporan.',
    },
    reportEdit: {
      title: 'Edit laporan',
      cancel: 'Batal',
      save: 'Simpan perubahan',
      saving: 'Menyimpan…',
      success: 'Perubahan laporan tersimpan.',
      invalid: 'Judul harus 8–160 karakter dan deskripsi 15–4000 karakter.',
      sensitive: 'Periksa dan hapus data pribadi atau tautan berlebihan sebelum menyimpan.',
      conflict: 'Laporan sudah berubah. Salin suntingan Anda sebelum memuat ulang halaman.',
      forbidden: 'Anda tidak dapat mengedit laporan ini.',
      limited: 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
      unavailable: 'Perubahan belum tersimpan. Coba lagi.',
      photos: 'Foto laporan',
      addPhoto: 'Tambah foto',
      photoHint:
        'Maks. 3 foto · JPG, PNG, WebP · EXIF/GPS dihapus otomatis, hindari wajah dan plat nomor.',
      photoResetNote:
        'Mengubah foto bersifat substantif: dukungan warga lain direset dan laporan terverifikasi kembali menunggu verifikasi.',
      uploadingPhoto: 'Mengunggah foto…',
      uploadFailed: 'Gagal mengunggah foto.',
      maxPhotos: 'Maksimal 3 foto per laporan.',
      photoPreview: 'Pratinjau foto',
    },
    detail: {
      backToFeed: 'Beranda',
      statusTimeline: 'Riwayat Status',
      beforeAfterTitle: 'Foto Sebelum & Sesudah',
      beforePhoto: 'Sebelum',
      afterPhoto: 'Sesudah',
      additionalPhotos: 'Foto Lainnya',
      commentsTitle: 'Diskusi',
      commentPlaceholder: 'Tulis kondisi terkini di lapangan...',
      replyPlaceholder: 'Tulis balasan...',
      replyButton: 'Balas',
      sendComment: 'Kirim',
      collapseThread: 'Lipat',
      expandThread: 'Buka',
      noComments: 'Belum ada komentar.',
      hiddenComment: 'Komentar disembunyikan oleh moderator.',
      replyDepthLimit: 'Batas kedalaman balasan tercapai.',
      flagTitle: 'Laporkan Konten',
      flagPlaceholder: 'Alasan (spam, data pribadi, bukan fasilitas publik)...',
      flagSubmit: 'Kirim',
      modQuickBox: 'Aksi Moderator',
    },
    map: {
      pageTitle: 'Peta 3D Jawa Barat',
      pageSubtitle:
        'Tinggi menunjukkan laporan aktif, warna menunjukkan urgensi, dan daerah kosong tampil netral.',
      miniTitle: 'Peta 3D Jabar',
      viewFullMap: 'Buka',
      noDataLabel: 'Belum ada data',
      activeReports: 'Aktif',
      totalReports: 'Total',
      resolutionLabel: 'Selesai',
      dominantCategory: 'Dominan',
      clickToFilter: 'Klik daerah untuk lihat feed',
      rankingTitle: 'Peringkat 27 Kab/Kota',
      rankingHint: 'Pilih daerah untuk menyaring laporan.',
      legendLow: 'Rendah',
      legendHigh: 'Tinggi',
      legendEmpty: 'Belum ada data',
      includeSeedToggle: 'Sertakan contoh',
      seedPreviewNote:
        'Menampilkan data contoh bercampur laporan nyata — berlabel “Contoh”, bukan statistik publik.',
      emptyRealNote:
        'Belum ada laporan nyata. Aktifkan “+ Contoh” untuk pratinjau peta dengan data contoh berlabel.',
      seedLoadError: 'Gagal memuat data contoh. ',
    },
    search: {
      recentTitle: 'Pencarian Terakhir',
      popularTitle: 'Pencarian Populer',
      regionsGroup: 'Kabupaten / Kota',
      categoriesGroup: 'Kategori',
      reportsGroup: 'Laporan',
      profilesGroup: 'Profil',
      scopeLabel: 'Jenis pencarian',
      scopeAll: 'Semua',
      scopeReports: 'Laporan',
      scopeProfiles: 'Profil',
      scopeRegions: 'Wilayah',
      resultsTitle: 'Hasil pencarian',
      resultsEmptyHint: 'Coba kata kunci lain atau ganti jenis pencarian.',
      profileReports: 'laporan',
      activeReports: 'laporan aktif',
      clearRegionFilter: 'Hapus filter wilayah',
      noResults: 'Tidak ada hasil yang cocok.',
      searchInRegion: 'Cari di wilayah ini',
      clearHistory: 'Hapus riwayat',
      viewAllResults: 'Lihat semua hasil',
      searchError: 'Pencarian gagal dimuat. Coba lagi.',
      invalidRegion: 'Daerah tidak dikenal. Pilih salah satu dari 27 kab/kota Jawa Barat.',
      errorTitle: 'Pencarian gagal dimuat.',
      errorBody: 'Ini kesalahan memuat, bukan hasil kosong. Silakan coba lagi.',
      invalidRegionTitle: 'Filter daerah tidak dikenal.',
      invalidRegionBody:
        'Daerah pada tautan ini bukan salah satu dari 27 kab/kota Jawa Barat, jadi hasil tidak dilebarkan ke semua daerah.',
      searchAllRegions: 'Cari di semua daerah',
      totalResults: (n) => `${n} hasil`,
      loadMoreError: 'Gagal memuat hasil berikutnya.',
    },
    rating: {
      title: 'Rating Fasilitas Warga',
      subtitle: 'Penilaian warga terhadap kondisi fasilitas publik di wilayah ini.',
      yourRating: 'Rating Anda',
      submitHint: 'Pilih 1–5 bintang untuk memberi penilaian.',
      savedToast: 'Rating wilayah tersimpan.',
      loginRequired: 'Masuk terlebih dahulu untuk memberi rating wilayah.',
      noRatingsYet: 'Belum ada penilaian warga.',
      smallSample: 'Sampel masih kecil (< 5 penilaian).',
      includesSeedNote: 'Menyertakan data contoh untuk pratinjau.',
      votesCount: (n) => `${n} penilaian`,
      starLabel: (n) => `${n} bintang`,
    },
    stats: {
      pageTitle: 'Statistik Jawa Barat',
      pageSubtitle:
        'Dihitung langsung dari laporan warga nyata. Data contoh dan tersembunyi tidak dihitung.',
      biasNoticeTitle: 'Catatan data',
      biasNoticeBody:
        'Angka mencerminkan laporan di platform, bukan sensus seluruh Jawa Barat. Nol laporan tidak berarti tanpa kerusakan.',
      realDataOnlyNote: 'Data warga nyata',
      kpiTotal: 'Total laporan',
      kpiActive: 'Aktif',
      kpiResolved: 'Selesai',
      kpiRate: 'Rasio selesai',
      rankingRegions: '27 Kabupaten/Kota',
      categoryDistribution: 'Kategori Fasilitas',
      trend30d: 'Tren 30 Hari',
      trendHint: 'Laporan warga nyata 30 hari terakhir.',
      medianDays: 'Median selesai',
      notEnoughData: 'Belum cukup',
      smallSampleNote: 'Sampel < 5 ditampilkan sebagai rasio mentah.',
      noRealReportsYet: 'Belum ada laporan warga nyata.',
      noRealReportsCta: 'Buat Laporan',
      previewSeedToggle: 'Pratinjau dengan data contoh',
      previewSeedActive: 'Menampilkan data contoh (bukan statistik resmi)',
      previewSeedSuffix: ' — termasuk laporan contoh berlabel, bukan statistik publik',
      statusBreakdown: 'Sebaran Status',
      ratingCol: 'Rating',
      avgRatingKpi: 'Rata-rata rating',
    },
    moderation: {
      pageTitle: 'Moderasi',
      pageSubtitle: 'Perbarui status, verifikasi bukti selesai, dan tinjau aduan konten.',
      accessDeniedTitle: 'Khusus Moderator',
      accessDeniedBody: 'Ganti ke akun Moderator untuk membuka panel ini.',
      tabQueue: 'Laporan',
      tabFlags: 'Aduan',
      tabHidden: 'Tersembunyi',
      changeStatus: 'Ubah status',
      proofPhotoRequired: 'Wajib unggah foto sesudah untuk status Selesai.',
      noteLabel: 'Catatan',
      saveStatus: 'Simpan',
      hideReasonPrompt: 'Alasan penyembunyian',
      dismissFlag: 'Abaikan',
      markReviewed: 'Selesai ditinjau',
      unhide: 'Tampilkan lagi',
      moderationReason: 'Alasan moderasi (wajib, untuk catatan audit)',
    },
    settings: {
      pageTitle: 'Pengaturan',
      pageSubtitle: 'Kelola akun, tampilan, bahasa, dan wilayah pantauan.',
      accountSection: 'Akun',
      googleSectionTitle: 'Masuk dengan Google',
      googleSectionDesc: 'Masuk cepat tanpa kata sandi dengan akun Google.',
      googleStatusReady: 'Segera hadir',
      dummySectionTitle: 'Akun demo',
      dummySectionDesc: 'Pilih peran warga atau moderator untuk mencoba fitur.',
      appearanceSection: 'Tampilan & Bahasa',
      languageLabel: 'Bahasa',
      themeLabel: 'Tema',
      densityLabel: 'Tampilan Feed',
      seedVisibilityLabel: 'Tampilkan laporan contoh di feed',
      homeRegionLabel: 'Daerah utama',
      pinnedRegionsTitle: 'Wilayah Dipantau',
      savedToast: 'Pengaturan tersimpan.',
    },
    rules: {
      pageTitle: 'Aturan & Privasi',
      pageSubtitle: 'Panduan ringkas agar forum tetap jujur, aman, dan bermanfaat.',
      sidebarTitle: 'Aturan',
      items: [
        {
          title: '1. Khusus Fasilitas Publik Jawa Barat',
          body: 'Laporkan infrastruktur dan layanan umum di 27 kabupaten/kota Jawa Barat.',
        },
        {
          title: '2. Tanpa Data Pribadi',
          body: 'Jangan unggah KTP, nomor HP, alamat rumah persis, atau wajah/plat nomor tanpa sensor.',
        },
        {
          title: '3. Hapus EXIF Otomatis',
          body: 'Metadata EXIF/GPS foto dihapus otomatis di server sebelum disimpan.',
        },
        {
          title: '4. Status Selesai Berbukti',
          body: 'Status Selesai wajib disertai foto sesudah dan merupakan klaim komunitas/moderator, bukan instansi resmi.',
        },
        {
          title: '5. Kuatkan, Bukan Duplikat',
          body: 'Gunakan tombol Kuatkan jika masalah yang sama sudah dilaporkan warga lain.',
        },
      ],
    },
    errors: {
      genericTitle: 'Terjadi kendala sementara',
      genericBody: 'Bagian lain tetap dapat digunakan. Coba muat ulang bagian ini.',
      retry: 'Coba lagi',
      codes: {
        request_failed: 'Terjadi kesalahan. Coba lagi sebentar lagi.',
        invalid_payload: 'Data yang dikirim tidak valid. Periksa kembali isian Anda.',
        payload_too_large: 'Ukuran permintaan melebihi batas aman.',
        rate_limited: 'Terlalu banyak permintaan dalam waktu singkat. Coba lagi sebentar lagi.',
        rate_limit_unavailable:
          'Layanan pembatas permintaan sedang tidak tersedia. Coba lagi sebentar lagi.',
        csrf_rejected: 'Permintaan lintas domain ditolak.',
        unauthenticated: 'Masuk terlebih dahulu untuk melanjutkan.',
        session_expired: 'Sesi Anda sudah berakhir. Masuk kembali untuk melanjutkan.',
        account_mismatch: 'Sesi akun berubah. Muat ulang lalu coba lagi.',
        account_not_found: 'Permintaan belum dapat diproses.',
        email_already_registered: 'Email tersebut sudah terdaftar. Masuk untuk melanjutkan.',
        invalid_credentials: 'Email atau kata sandi salah.',
        email_invalid: 'Format alamat email tidak valid.',
        weak_password: 'Kata sandi belum memenuhi syarat keamanan.',
        terms_required: 'Anda wajib menyetujui Syarat & Ketentuan serta Kebijakan Privasi.',
        registration_failed: 'Pendaftaran belum dapat diproses. Periksa kembali data Anda.',
        otp_invalid: 'Kode OTP salah atau sudah kedaluwarsa.',
        reset_code_invalid: 'Kode reset salah atau sudah kedaluwarsa. Minta kode baru.',
        otp_delivery_unavailable: 'Kode OTP belum dapat dikirim. Coba lagi sebentar lagi.',
        google_oauth_failed: 'Gagal memulai login Google. Coba lagi sebentar lagi.',
        google_sandbox_disabled:
          'Login Google belum aktif. Gunakan masuk dengan email dan kata sandi.',
        invalid_region: 'Daerah pencarian tidak dikenal.',
        search_failed: 'Pencarian gagal dimuat. Silakan coba lagi.',
        stats_failed: 'Statistik gagal dimuat. Silakan coba lagi.',
        vote_login_required: 'Masuk terlebih dahulu untuk memberi suara pada laporan.',
        vote_failed: 'Gagal memproses dukungan.',
        comment_login_required: 'Masuk terlebih dahulu untuk mengirim komentar.',
        comment_failed: 'Gagal menambahkan komentar.',
        report_login_required: 'Silakan masuk terlebih dahulu untuk membuat laporan.',
        report_create_failed: 'Gagal menerbitkan laporan.',
        report_load_failed: 'Gagal memuat laporan.',
        report_not_found: 'Laporan tidak ditemukan.',
        report_edit_login_required: 'Masuk dahulu untuk mengedit laporan.',
        report_update_failed: 'Gagal menyimpan perubahan laporan.',
        flag_login_required: 'Masuk terlebih dahulu untuk melaporkan konten.',
        flag_failed: 'Gagal mengirim aduan konten.',
        rating_login_required: 'Masuk terlebih dahulu untuk memberi rating wilayah.',
        rating_failed: 'Gagal menyimpan rating wilayah.',
        rating_load_failed: 'Gagal memuat rating wilayah.',
        upload_login_required: 'Silakan masuk terlebih dahulu sebelum mengunggah foto.',
        upload_failed: 'Gagal mengunggah foto.',
        photo_invalid: 'Jenis foto tidak dikenali.',
        photo_required: 'Berkas foto wajib disertakan.',
        forbidden: 'Anda tidak memiliki akses untuk tindakan ini.',
        status_transition_invalid:
          'Perubahan status itu tidak diizinkan dari status laporan saat ini.',
        status_reason_required: 'Alasan wajib diisi (min. 5 karakter) untuk perubahan status ini.',
        status_proof_required: 'Status Selesai wajib disertai foto bukti sesudah.',
        status_proof_not_allowed: 'Foto bukti hanya boleh disertakan untuk status Selesai.',
        status_update_failed: 'Gagal memperbarui status laporan. Coba lagi sebentar lagi.',
        notifications_failed: 'Gagal memuat notifikasi. Coba lagi sebentar lagi.',
        account_locked:
          'Akun dikunci sementara demi keamanan karena terlalu banyak percobaan masuk yang gagal. Coba lagi dalam {minutes} menit, atau gunakan Lupa kata sandi.',
        session_password_changed:
          'Sesi Anda berakhir karena kata sandi akun diganti. Silakan masuk lagi dengan kata sandi baru.',
        email_unverified:
          'Email Anda belum terverifikasi. Masukkan kode verifikasi 6 digit yang kami kirim ke email Anda.',
        credentials_required: 'Email dan kata sandi wajib diisi dengan benar.',
        username_taken: 'Username sudah digunakan warga lain. Pilih username lain.',
        username_invalid:
          'Username harus 3–24 karakter (huruf kecil, angka, titik, garis bawah, atau strip).',
        username_reserved: 'Username tersebut tidak dapat digunakan. Pilih username lain.',
        display_name_invalid: 'Nama tampilan harus antara 3 hingga 60 karakter.',
        region_invalid: 'Wilayah kabupaten/kota tidak valid.',
        otp_attempts_exceeded:
          'Terlalu banyak percobaan OTP salah. Silakan kirim ulang kode OTP baru.',
        otp_resend_cooldown: 'Tunggu {seconds} detik sebelum mengirim ulang OTP.',
      },
    },
    common: {
      cancel: 'Batal',
      close: 'Tutup',
      save: 'Simpan',
      saveChanges: 'Simpan perubahan',
      delete: 'Hapus',
      remove: 'Hapus',
      clear: 'Hapus',
      reset: 'Reset',
      hide: 'Sembunyikan',
      show: 'Lihat',
      loading: 'Memuat...',
      retry: 'Coba lagi',
      dismissNotification: 'Tutup notifikasi',
      loadingReports: 'Memuat daftar laporan',
      loadingRegion: 'Memuat halaman daerah',
      loadingReportForm: 'Memuat formulir laporan',
      loadingSettings: 'Memuat pengaturan',
      loadingModeration: 'Memuat panel moderasi',
      loadingMap: 'Memuat peta 3D Jawa Barat',
      loadingStats: 'Memuat statistik Jawa Barat',
      loadingAuth: 'Memuat halaman masuk dan daftar',
      termsAndConditions: 'Syarat & Ketentuan',
      privacyPolicy: 'Kebijakan Privasi',
      communityRules: 'Aturan Komunitas',
      citizen: 'Warga',
      signedOut: 'Berhasil keluar.',
      notifications: 'Notifikasi',
    },
  },
  en: {
    appName: 'Komplain Jabar',
    appTagline: 'West Java Public Facility Forum',
    scopeBadge: '27 Regions',
    nav: {
      home: 'Home',
      map: '3D Map',
      stats: 'Statistics',
      report: 'Report',
      moderation: 'Moderation',
      rules: 'Rules',
      settings: 'Settings',
      searchPlaceholder: 'Search reports...',
      createReportCta: 'Report',
      myRegions: 'My Regions',
      allRegions: '27 West Java Regions',
      categories: 'Categories',
      filterRegionsPlaceholder: 'Filter regions...',
      noPinnedRegions: 'No pinned regions yet.',
      pinRegion: 'Pin region',
      unpinRegion: 'Unpin region',
      openMenu: 'Open menu',
      closeMenu: 'Close menu',
    },
    theme: {
      light: 'Light',
      dark: 'Dark',
      switchToDark: 'Dark theme',
      switchToLight: 'Light theme',
    },
    auth: {
      signIn: 'Sign in',
      signOut: 'Sign out',
      guestMode: 'Guest',
      dummyBadge: 'Demo accounts',
      dummyTitle: 'Sign in',
      dummySubtitle: 'Pick a demo account to try citizen or moderator flows.',
      googleButton: 'Continue with Google',
      googlePendingNote: 'Soon',
      activeLabel: 'Active',
      chooseLabel: 'Use',
      loginRequiredVote: 'Sign in to endorse reports.',
      loginRequiredComment: 'Sign in to comment.',
      loginRequiredReport: 'Sign in to create a report.',
      openSettings: 'Settings',
      sessionExpired: 'Your session has expired. Sign in again to continue.',
      loginRequiredNotifications: 'Sign in to see your notifications.',
    },
    feed: {
      sortTrending: 'Trending',
      sortNewest: 'Newest',
      sortSupported: 'Top',
      statusAll: 'All',
      statusActive: 'Active',
      densityCard: 'Card',
      densityCompact: 'Compact',
      includeSeed: 'Show examples',
      hideSeed: 'Hide examples',
      seedBadge: 'Example',
      seedExample: 'Example',
      edited: 'edited',
      lockedResolved: 'Resolved report: endorsements and comments are locked.',
      lockedSeed: 'Example report: endorsements and comments are locked.',
      upvoteLabel: 'Endorse',
      upvotedLabel: 'Endorsed',
      downvoteLabel: 'Downvote',
      downvotedLabel: 'Downvoted',
      ownDownvoteBlocked:
        'Authors cannot downvote their own report. Withdraw support with the upvote button, or edit/delete the report.',
      commentsUnit: 'comments',
      share: 'Share',
      shareCopied: 'Link copied.',
      shareTitle: 'Share report',
      shareWhatsApp: 'WhatsApp',
      shareX: 'X (Twitter)',
      shareFacebook: 'Facebook',
      shareTelegram: 'Telegram',
      shareCopyLink: 'Copy link',
      shareNative: 'More options',
      shareDownloadPhoto: 'Download photo',
      joinRegion: 'Join Region',
      joinRegionShort: 'Join',
      joinedRegion: 'Joined',
      communityHighlights: 'Community Highlights',
      recentPosts: 'Recent Posts',
      clearRecent: 'Clear',
      flagContent: 'Flag',
      emptyTitle: 'No reports yet',
      emptyDescription: 'Adjust filters or submit the first report for this region.',
      resetFilters: 'Reset filters',
      collectiveSupport: (n) => (n === 0 ? 'No endorsements yet' : `${n} citizens endorsed`),
      loadMore: 'Load more',
      allLoaded: 'All reports loaded.',
      resultsCount: (n) => `${n} ${n === 1 ? 'report' : 'reports'}`,
      offlineBanner: 'You are offline. Waiting to reconnect.',
      emptyComboDescription:
        'No reports match this combination of filters. Reset the filters to see everything again.',
      loadMoreError: 'Could not load more reports.',
    },
    status: {
      baru: 'New',
      terverifikasi: 'Verified',
      ditangani: 'In Progress',
      selesai: 'Resolved',
      disembunyikan: 'Hidden',
    },
    statusHonestNote:
      '"Resolved" is backed by community/moderator photo proof, not an official agency statement.',
    categories: {
      'jalan-trotoar': 'Roads & Sidewalks',
      'lampu-jalan': 'Street Lighting',
      'drainase-banjir': 'Drainage & Floods',
      sampah: 'Waste',
      'air-bersih': 'Clean Water',
      transportasi: 'Transport',
      'ruang-publik': 'Public Spaces',
      'layanan-publik': 'Schools & Clinics',
      lainnya: 'Other',
    },
    reportForm: {
      pageTitle: 'New Report',
      pageSubtitle: 'Report public facility issues across West Java’s 27 regions.',
      privacyTitle: 'Privacy',
      privacyBody:
        'Avoid exact addresses, phone numbers, or personal data. Photo location metadata (EXIF) is stripped automatically.',
      draftRecovered: 'Previous draft restored.',
      draftSaved: 'Draft saved',
      discardDraft: 'Discard',
      duplicateTitle: 'Similar reports found',
      duplicateHint: 'Endorse an existing report if it is the same issue:',
      duplicateAction: 'View',
      fieldTitle: 'Title',
      fieldTitlePlaceholder: 'Example: Deep pothole at the main intersection slow lane',
      fieldRegion: 'Regency / City',
      fieldCategory: 'Category',
      fieldDistrict: 'District (optional)',
      fieldDistrictPlaceholder: 'Example: Buahbatu',
      fieldLocation: 'Landmark (optional)',
      fieldLocationPlaceholder: 'Example: Near south arterial bus stop',
      fieldLocationHint: 'Use a public landmark, not a private address.',
      fieldBody: 'Description',
      fieldBodyPlaceholder: 'Describe the issue and how it affects nearby residents...',
      fieldPhotos: 'Photos (optional, max 3)',
      fieldPhotosHint: 'JPEG/PNG/WebP up to 5 MB. EXIF/GPS stripped automatically.',
      uploadingPhoto: 'Uploading...',
      removePhoto: 'Remove',
      submitButton: 'Publish Report',
      submittingButton: 'Publishing...',
      mustSignInHint: 'Sign in first to publish a report.',
    },
    reportEdit: {
      title: 'Edit report',
      cancel: 'Cancel',
      save: 'Save changes',
      saving: 'Saving…',
      success: 'Report changes saved.',
      invalid: 'The title must be 8–160 characters and the description 15–4000 characters.',
      sensitive: 'Remove personal details or excessive links before saving.',
      conflict: 'This report has changed. Copy your edits before reloading the page.',
      forbidden: 'You cannot edit this report.',
      limited: 'Too many attempts. Wait a moment and try again.',
      unavailable: 'Changes could not be saved. Try again.',
      photos: 'Report photos',
      addPhoto: 'Add photo',
      photoHint:
        'Max 3 photos · JPG, PNG, WebP · EXIF/GPS is stripped automatically; avoid faces and license plates.',
      photoResetNote:
        'Changing photos is substantive: other citizens’ support is reset and a verified report returns to awaiting verification.',
      uploadingPhoto: 'Uploading photo…',
      uploadFailed: 'Failed to upload photo.',
      maxPhotos: 'Maximum 3 photos per report.',
      photoPreview: 'Photo preview',
    },
    detail: {
      backToFeed: 'Home',
      statusTimeline: 'Status History',
      beforeAfterTitle: 'Before & After Proof',
      beforePhoto: 'Before',
      afterPhoto: 'After',
      additionalPhotos: 'More Photos',
      commentsTitle: 'Discussion',
      commentPlaceholder: 'Share an on-site update...',
      replyPlaceholder: 'Write a reply...',
      replyButton: 'Reply',
      sendComment: 'Post',
      collapseThread: 'Collapse',
      expandThread: 'Expand',
      noComments: 'No comments yet.',
      hiddenComment: 'Comment hidden by a moderator.',
      replyDepthLimit: 'Reply depth limit reached.',
      flagTitle: 'Flag Content',
      flagPlaceholder: 'Reason (spam, personal data, off-topic)...',
      flagSubmit: 'Submit',
      modQuickBox: 'Moderator Actions',
    },
    map: {
      pageTitle: 'West Java 3D Map',
      pageSubtitle:
        'Height shows active reports, color shows urgency, and empty regions stay neutral.',
      miniTitle: 'West Java 3D Map',
      viewFullMap: 'Open',
      noDataLabel: 'No data yet',
      activeReports: 'Active',
      totalReports: 'Total',
      resolutionLabel: 'Resolved',
      dominantCategory: 'Top issue',
      clickToFilter: 'Click a region to filter feed',
      rankingTitle: '27 Regions Ranking',
      rankingHint: 'Select a region to filter reports.',
      legendLow: 'Low',
      legendHigh: 'High',
      legendEmpty: 'No data',
      includeSeedToggle: 'Include examples',
      seedPreviewNote:
        'Showing example data mixed with real reports — labelled “Example”, not public statistics.',
      emptyRealNote:
        'No real reports yet. Switch to “+ Examples” to preview the map with labelled example data.',
      seedLoadError: 'Could not load example data. ',
    },
    search: {
      recentTitle: 'Recent Searches',
      popularTitle: 'Popular Searches',
      regionsGroup: 'Regencies & Cities',
      categoriesGroup: 'Categories',
      reportsGroup: 'Reports',
      profilesGroup: 'Profiles',
      scopeLabel: 'Search type',
      scopeAll: 'All',
      scopeReports: 'Reports',
      scopeProfiles: 'Profiles',
      scopeRegions: 'Regions',
      resultsTitle: 'Search results',
      resultsEmptyHint: 'Try another keyword or switch the search type.',
      profileReports: 'reports',
      activeReports: 'active reports',
      clearRegionFilter: 'Clear region filter',
      noResults: 'No matching results found.',
      searchInRegion: 'Search in this region',
      clearHistory: 'Clear history',
      viewAllResults: 'View all results',
      searchError: 'Search failed to load. Please try again.',
      invalidRegion: 'Unknown region. Pick one of West Java’s 27 regencies/cities.',
      errorTitle: 'Search could not be loaded.',
      errorBody: 'This is a loading error, not an empty result. Please try again.',
      invalidRegionTitle: 'Unknown region filter.',
      invalidRegionBody:
        'The region in this link is not one of the 27 West Java regencies/cities, so results were not widened to all regions.',
      searchAllRegions: 'Search all regions',
      totalResults: (n) => `${n} results`,
      loadMoreError: 'Could not load more results.',
    },
    rating: {
      title: 'Citizen Facility Rating',
      subtitle: 'Citizen ratings of public facility quality in this region.',
      yourRating: 'Your Rating',
      submitHint: 'Select 1–5 stars to rate this region.',
      savedToast: 'Region rating saved.',
      loginRequired: 'Sign in first to rate this region.',
      noRatingsYet: 'No citizen ratings yet.',
      smallSample: 'Small sample (< 5 ratings).',
      includesSeedNote: 'Includes example data for preview.',
      votesCount: (n) => `${n} ${n === 1 ? 'rating' : 'ratings'}`,
      starLabel: (n) => `${n} ${n === 1 ? 'star' : 'stars'}`,
    },
    stats: {
      pageTitle: 'West Java Statistics',
      pageSubtitle:
        'Computed live from real citizen reports. Examples and hidden posts are excluded.',
      biasNoticeTitle: 'Data note',
      biasNoticeBody:
        'Figures reflect submitted reports, not a full provincial census. Zero reports does not mean zero issues.',
      realDataOnlyNote: 'Real citizen data',
      kpiTotal: 'Total reports',
      kpiActive: 'Active',
      kpiResolved: 'Resolved',
      kpiRate: 'Resolution rate',
      rankingRegions: '27 Regencies & Cities',
      categoryDistribution: 'Facility Categories',
      trend30d: '30-Day Trend',
      trendHint: 'Real citizen reports over the last 30 days.',
      medianDays: 'Median resolution',
      notEnoughData: 'Not enough data',
      smallSampleNote: 'Samples < 5 are shown as raw ratios.',
      noRealReportsYet: 'No real citizen reports yet.',
      noRealReportsCta: 'New Report',
      previewSeedToggle: 'Preview with example data',
      previewSeedActive: 'Showing example data (not official stats)',
      previewSeedSuffix: ' — includes labelled example reports, not public statistics',
      statusBreakdown: 'Status Breakdown',
      ratingCol: 'Rating',
      avgRatingKpi: 'Avg rating',
    },
    moderation: {
      pageTitle: 'Moderation',
      pageSubtitle: 'Update statuses, verify resolution photos, and review flags.',
      accessDeniedTitle: 'Moderator Only',
      accessDeniedBody: 'Switch to a Moderator account to access this panel.',
      tabQueue: 'Reports',
      tabFlags: 'Flags',
      tabHidden: 'Hidden',
      changeStatus: 'Change status',
      proofPhotoRequired: 'After-photo proof is required for Resolved status.',
      noteLabel: 'Note',
      saveStatus: 'Save',
      hideReasonPrompt: 'Reason for hiding',
      dismissFlag: 'Dismiss',
      markReviewed: 'Mark reviewed',
      unhide: 'Unhide',
      moderationReason: 'Moderation reason (required, for the audit log)',
    },
    settings: {
      pageTitle: 'Settings',
      pageSubtitle: 'Manage your account, appearance, language, and pinned regions.',
      accountSection: 'Account',
      googleSectionTitle: 'Sign in with Google',
      googleSectionDesc: 'Fast, passwordless sign-in with your Google account.',
      googleStatusReady: 'Coming soon',
      dummySectionTitle: 'Demo accounts',
      dummySectionDesc: 'Switch between citizen and moderator roles to try features.',
      appearanceSection: 'Appearance & Language',
      languageLabel: 'Language',
      themeLabel: 'Theme',
      densityLabel: 'Feed Density',
      seedVisibilityLabel: 'Show example reports in feed',
      homeRegionLabel: 'Home region',
      pinnedRegionsTitle: 'Pinned Regions',
      savedToast: 'Settings saved.',
    },
    rules: {
      pageTitle: 'Rules & Privacy',
      pageSubtitle: 'Simple guidelines keeping the forum honest, safe, and useful.',
      sidebarTitle: 'Rules',
      items: [
        {
          title: '1. West Java Public Facilities Only',
          body: 'Report public infrastructure across West Java’s 27 regencies and cities.',
        },
        {
          title: '2. Zero Personal Data',
          body: 'Never share ID numbers, phone numbers, exact home addresses, or unblurred faces/plates.',
        },
        {
          title: '3. Automatic EXIF Removal',
          body: 'Photo EXIF/GPS metadata is automatically stripped on the server.',
        },
        {
          title: '4. Proof-Backed Resolved Status',
          body: 'Resolved requires after-photo proof and reflects a community/moderator claim, not an official agency statement.',
        },
        {
          title: '5. Endorse Instead of Duplicating',
          body: 'Endorse an existing report when neighbors have already reported the same issue.',
        },
      ],
    },
    errors: {
      genericTitle: 'Something went wrong',
      genericBody: 'Other parts of the page still work. Try reloading this section.',
      retry: 'Retry',
      codes: {
        request_failed: 'Something went wrong. Please try again in a moment.',
        invalid_payload: 'The data you sent is invalid. Please check your input.',
        payload_too_large: 'The request exceeds the safe size limit.',
        rate_limited: 'Too many requests in a short time. Please try again in a moment.',
        rate_limit_unavailable: 'The rate-limit service is unavailable. Please try again shortly.',
        csrf_rejected: 'Cross-site request rejected.',
        unauthenticated: 'Sign in first to continue.',
        session_expired: 'Your session has expired. Sign in again to continue.',
        account_mismatch: 'Your account session changed. Reload and try again.',
        account_not_found: 'Your request could not be processed.',
        email_already_registered: 'That email is already registered. Sign in to continue.',
        invalid_credentials: 'Invalid email or password.',
        email_invalid: 'Invalid email address format.',
        weak_password: 'Your password does not meet the security requirements.',
        terms_required: 'You must agree to the Terms & Conditions and Privacy Policy.',
        registration_failed: 'Registration could not be processed. Please check your details.',
        otp_invalid: 'The OTP code is incorrect or has expired.',
        reset_code_invalid: 'The reset code is incorrect or has expired. Request a new code.',
        otp_delivery_unavailable: 'The OTP code could not be sent. Please try again shortly.',
        google_oauth_failed: 'Could not start Google sign-in. Please try again shortly.',
        google_sandbox_disabled:
          'Google sign-in is not active yet. Use email and password instead.',
        invalid_region: 'Unknown search region.',
        search_failed: 'Search failed to load. Please try again.',
        stats_failed: 'Statistics failed to load. Please try again.',
        vote_login_required: 'Sign in first to vote on this report.',
        vote_failed: 'Could not process your vote.',
        comment_login_required: 'Sign in first to post a comment.',
        comment_failed: 'Could not add your comment.',
        report_login_required: 'Sign in first to create a report.',
        report_create_failed: 'Could not publish your report.',
        report_load_failed: 'Could not load reports.',
        report_not_found: 'Report not found.',
        report_edit_login_required: 'Sign in first to edit this report.',
        report_update_failed: 'Could not save your report changes.',
        flag_login_required: 'Sign in first to flag content.',
        flag_failed: 'Could not send your content flag.',
        rating_login_required: 'Sign in first to rate this region.',
        rating_failed: 'Could not save the region rating.',
        rating_load_failed: 'Could not load the region rating.',
        upload_login_required: 'Sign in first before uploading a photo.',
        upload_failed: 'Could not upload the photo.',
        photo_invalid: 'Unrecognized photo type.',
        photo_required: 'A photo file is required.',
        forbidden: 'You do not have access to this action.',
        status_transition_invalid: 'That status change is not allowed from the current status.',
        status_reason_required: 'A reason (min. 5 characters) is required for this status change.',
        status_proof_required: 'Resolved status requires an after-photo proof.',
        status_proof_not_allowed: 'Proof photo may only be attached for Resolved status.',
        status_update_failed: 'Failed to update report status. Please try again shortly.',
        notifications_failed: 'Could not load notifications. Please try again shortly.',
        account_locked:
          'Your account is temporarily locked for security after too many failed sign-in attempts. Try again in {minutes} minutes, or use Forgot your password.',
        session_password_changed:
          'Your session ended because your account password was changed. Please sign in again with your new password.',
        email_unverified:
          'Your email is not verified yet. Enter the 6-digit verification code we sent to your email.',
        credentials_required: 'Email and password are required.',
        username_taken: 'That username is already taken. Choose another one.',
        username_invalid:
          'Username must be 3–24 characters (lowercase letters, numbers, dots, underscores, or hyphens).',
        username_reserved: 'That username cannot be used. Choose another one.',
        display_name_invalid: 'Display name must be between 3 and 60 characters.',
        region_invalid: 'Invalid regency/city region.',
        otp_attempts_exceeded: 'Too many incorrect OTP attempts. Please request a new OTP code.',
        otp_resend_cooldown: 'Wait {seconds} seconds before resending the OTP.',
      },
    },
    common: {
      cancel: 'Cancel',
      close: 'Close',
      save: 'Save',
      saveChanges: 'Save changes',
      delete: 'Delete',
      remove: 'Remove',
      clear: 'Clear',
      reset: 'Reset',
      hide: 'Hide',
      show: 'Show',
      loading: 'Loading...',
      retry: 'Try again',
      dismissNotification: 'Dismiss notification',
      loadingReports: 'Loading report list',
      loadingRegion: 'Loading region page',
      loadingReportForm: 'Loading report form',
      loadingSettings: 'Loading settings',
      loadingModeration: 'Loading moderation panel',
      loadingMap: 'Loading West Java 3D map',
      loadingStats: 'Loading West Java statistics',
      loadingAuth: 'Loading sign-in and sign-up page',
      termsAndConditions: 'Terms & Conditions',
      privacyPolicy: 'Privacy Policy',
      communityRules: 'Community Rules',
      citizen: 'Citizen',
      signedOut: 'Signed out.',
      notifications: 'Notifications',
    },
  },
};

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}
