'use client';

import { useMemo, useState } from 'react';
import {
  Button,
  EmptyState,
  InputWell,
  SeedBadge,
  Tooltip,
  WellBox,
} from '@/components/ui/Primitives';
import { FeaturedReportCard } from '@/components/ui/FeaturedReportCard';
import { ReportRow } from '@/components/ui/ReportRow';
import { FACILITY_CATEGORIES } from '@/lib/constants';
import { useDummyUser } from '@/lib/dummy-auth';
import { SAMPLE_REPORTS, getSampleUrgency } from '@/lib/sample-data';
import styles from './FeedSkeleton.module.css';

type SortMode = 'trending' | 'terbaru' | 'didukung';

export function FeedSkeleton() {
  const user = useDummyUser();
  const [sort, setSort] = useState<SortMode>('trending');
  const [selectedCategory, setSelectedCategory] = useState<string>('semua');
  const [query, setQuery] = useState('');

  const filteredReports = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const list = SAMPLE_REPORTS.filter((report) => {
      if (selectedCategory !== 'semua' && report.categorySlug !== selectedCategory) {
        return false;
      }
      if (!normalized) return true;
      return (
        report.title.toLowerCase().includes(normalized) ||
        report.body.toLowerCase().includes(normalized) ||
        report.regionDisplayName.toLowerCase().includes(normalized)
      );
    });

    return [...list].sort((a, b) => {
      if (sort === 'didukung') return b.votes - a.votes;
      if (sort === 'terbaru') return a.ageDays - b.ageDays;
      return getSampleUrgency(b) - getSampleUrgency(a);
    });
  }, [query, selectedCategory, sort]);

  const topReport = filteredReports[0];
  const restReports = filteredReports.slice(1);

  return (
    <div className={styles.stack}>
      <header className={styles.pageHead}>
        <div className={styles.headCopy}>
          <div className={styles.headBadges}>
            <SeedBadge label="Data Contoh · Kerangka Fase 1" />
            <span className={`${styles.scopeTag} mono`}>27 Kab/Kota Jawa Barat</span>
          </div>
          <h1 className={styles.title}>Komplain Fasilitas Jawa Barat</h1>
          <p className={styles.subtitle}>
            Laporkan fasilitas publik bermasalah, kuatkan keluhan tetangga, dan pantau progresnya
            hingga ada bukti selesai.
          </p>
        </div>

        <WellBox className={styles.sessionWell}>
          <span className={`${styles.sessionLabel} mono`}>Sesi sementara</span>
          <span className={styles.sessionValue}>
            {user ? `${user.displayName} (${user.role})` : 'Mode Pembaca Publik'}
          </span>
          <span className={styles.sessionHint}>
            Klik ikon akun di sudut kanan bar bawah untuk ganti peran dummy.
          </span>
        </WellBox>
      </header>

      <section className={styles.controlsCard} aria-label="Filter dan sortir laporan contoh">
        <div className={styles.sortRow}>
          <div className={styles.sortGroup} role="group" aria-label="Urutkan laporan">
            {(
              [
                ['trending', 'Trending'],
                ['terbaru', 'Terbaru'],
                ['didukung', 'Paling didukung'],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                variant={sort === value ? 'primary' : 'secondary'}
                onClick={() => setSort(value)}
                aria-pressed={sort === value}
              >
                {label}
              </Button>
            ))}
          </div>

          <Tooltip text="Skor urgensi menggabungkan log(vote), lama laporan aktif, status terverifikasi, dan adanya foto.">
            <span className={`${styles.formulaTip} mono`} tabIndex={0}>
              Rumus urgensi?
            </span>
          </Tooltip>
        </div>

        <div className={styles.searchGrid}>
          <InputWell
            id="feed-search"
            label="Cari laporan contoh"
            placeholder="Cari jalan berlubang, lampu mati, Kota Bandung..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <div className={styles.categoryRow} role="group" aria-label="Filter kategori fasilitas">
          <button
            type="button"
            className={`${styles.filterChip} ${selectedCategory === 'semua' ? styles.filterChipActive : ''}`}
            onClick={() => setSelectedCategory('semua')}
            aria-pressed={selectedCategory === 'semua'}
          >
            Semua kategori
          </button>
          {FACILITY_CATEGORIES.slice(0, 6).map((cat) => (
            <button
              key={cat.slug}
              type="button"
              className={`${styles.filterChip} ${selectedCategory === cat.slug ? styles.filterChipActive : ''}`}
              onClick={() => setSelectedCategory(cat.slug)}
              aria-pressed={selectedCategory === cat.slug}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </section>

      {topReport ? (
        <section className={styles.feedList} aria-label="Daftar laporan contoh">
          <FeaturedReportCard report={topReport} urgencyScore={getSampleUrgency(topReport)} />
          {restReports.map((report) => (
            <ReportRow key={report.id} report={report} />
          ))}
        </section>
      ) : (
        <EmptyState
          title="Belum ada laporan contoh yang cocok"
          description="Coba ubah kata kunci pencarian atau pilih semua kategori untuk melihat kembali daftar contoh."
          action={
            <Button
              variant="primary"
              onClick={() => {
                setQuery('');
                setSelectedCategory('semua');
              }}
            >
              Reset filter
            </Button>
          }
        />
      )}
    </div>
  );
}
