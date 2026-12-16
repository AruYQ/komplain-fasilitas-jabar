import styles from './Skeleton.module.css';

export function FeedCardSkeleton() {
  return (
    <div className={styles.card} aria-hidden="true">
      <div className={styles.metaRow}>
        <span className="skeletonBlock" style={{ width: 96, height: 14 }} />
        <span className="skeletonBlock" style={{ width: 72, height: 14 }} />
        <span className="skeletonBlock" style={{ width: 64, height: 18, borderRadius: 999 }} />
      </div>
      <div className="skeletonBlock" style={{ width: '82%', height: 22 }} />
      <div className="skeletonBlock" style={{ width: '100%', height: 14 }} />
      <div className="skeletonBlock" style={{ width: '68%', height: 14 }} />
      <div className={styles.actionRow}>
        <span className="skeletonBlock" style={{ width: 102, height: 32, borderRadius: 999 }} />
        <span className="skeletonBlock" style={{ width: 78, height: 32, borderRadius: 999 }} />
        <span className="skeletonBlock" style={{ width: 78, height: 32, borderRadius: 999 }} />
      </div>
    </div>
  );
}

export function FeedListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={styles.stack} role="status" aria-label="Memuat daftar laporan">
      {Array.from({ length: count }).map((_, idx) => (
        <FeedCardSkeleton key={idx} />
      ))}
    </div>
  );
}

export function MapSkeleton() {
  return (
    <div className={styles.card} role="status" aria-label="Memuat peta 3D Jawa Barat">
      <div className="skeletonBlock" style={{ width: '45%', height: 22 }} />
      <div className="skeletonBlock" style={{ width: '100%', height: 360, borderRadius: 12 }} />
    </div>
  );
}

export function StatsSkeleton() {
  return (
    <div className={styles.stack} role="status" aria-label="Memuat statistik Jawa Barat">
      <div className={styles.kpiGrid}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={styles.card}>
            <span className="skeletonBlock" style={{ width: '65%', height: 13 }} />
            <span className="skeletonBlock" style={{ width: '40%', height: 28 }} />
          </div>
        ))}
      </div>
      <div className={styles.card}>
        <div className="skeletonBlock" style={{ width: '35%', height: 18 }} />
        <div className="skeletonBlock" style={{ width: '100%', height: 220 }} />
      </div>
    </div>
  );
}
