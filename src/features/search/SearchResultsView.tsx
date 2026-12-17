'use client';

import Link from 'next/link';
import type { SearchResultsPayload, SearchScope } from '@/features/reports/types';
import { WEST_JAVA_REGIONS } from '@/lib/constants';
import { useI18n } from '@/lib/preferences-store';
import styles from './SearchResultsView.module.css';

function buildUrl(query: string, scope: SearchScope, regionSlug: string | null): string {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  params.set('jenis', scope);
  if (regionSlug) params.set('daerah', regionSlug);
  return `/cari?${params.toString()}`;
}

export function SearchResultsView({ payload }: { payload: SearchResultsPayload }) {
  const { locale, t } = useI18n();
  const { query, scope, regionSlug } = payload;
  const scopedRegion = regionSlug
    ? (WEST_JAVA_REGIONS.find((region) => region.slug === regionSlug) ?? null)
    : null;

  const scopeOptions: Array<{ value: SearchScope; label: string }> = [
    { value: 'all', label: t.search.scopeAll },
    { value: 'reports', label: t.search.scopeReports },
    { value: 'profiles', label: t.search.scopeProfiles },
    { value: 'regions', label: t.search.scopeRegions },
  ];

  const totalResults =
    payload.reports.length +
    payload.profiles.length +
    payload.regions.length +
    payload.categories.length;

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>
        {t.search.resultsTitle}
        {query ? (
          <>
            {' '}
            <span className={styles.queryText}>&ldquo;{query}&rdquo;</span>
          </>
        ) : null}
      </h1>

      <form className={styles.searchForm} action="/cari" method="get" role="search">
        <input
          type="search"
          name="q"
          defaultValue={query}
          className={styles.searchInput}
          placeholder={t.nav.searchPlaceholder}
          aria-label={t.nav.searchPlaceholder}
          autoComplete="off"
        />
        <input type="hidden" name="jenis" value={scope} />
        {regionSlug ? <input type="hidden" name="daerah" value={regionSlug} /> : null}
        <button type="submit" className={styles.searchSubmit}>
          {locale === 'en' ? 'Search' : 'Cari'}
        </button>
      </form>

      <nav className={styles.scopeTabs} aria-label={t.search.scopeLabel}>
        {scopeOptions.map((option) => (
          <Link
            key={option.value}
            href={buildUrl(query, option.value, regionSlug)}
            aria-current={scope === option.value ? 'page' : undefined}
            className={`${styles.scopeTab} ${scope === option.value ? styles.scopeTabActive : ''}`}
          >
            {option.label}
          </Link>
        ))}
        {scopedRegion ? (
          <span className={styles.regionChip}>
            <span>{scopedRegion.displayName}</span>
            <Link
              href={buildUrl(query, scope, null)}
              className={styles.regionChipRemove}
              aria-label={`${t.search.clearRegionFilter} ${scopedRegion.displayName}`}
            >
              ×
            </Link>
          </span>
        ) : null}
      </nav>

      {totalResults === 0 ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyTitle}>{t.search.noResults}</p>
          <p className={styles.emptyHint}>{t.search.resultsEmptyHint}</p>
        </div>
      ) : null}

      {payload.reports.length > 0 ? (
        <section className={styles.group} aria-label={t.search.reportsGroup}>
          <h2 className={styles.groupTitle}>{t.search.reportsGroup}</h2>
          <ul className={styles.resultList}>
            {payload.reports.map((report) => (
              <li key={report.id}>
                <Link href={`/laporan/${report.id}`} className={styles.resultCard}>
                  {report.thumbPath ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={report.thumbPath}
                      alt=""
                      className={styles.reportThumb}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <span className={styles.reportThumbFallback} aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        width="16"
                        height="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      >
                        <path d="M5 7h14M5 12h14M5 17h9" />
                      </svg>
                    </span>
                  )}
                  <span className={styles.resultBody}>
                    <span className={styles.resultTitle}>{report.title}</span>
                    <span className={styles.resultMeta}>
                      <span>{report.regionDisplayName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t.status[report.status]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="mono">▲ {report.voteCount}</span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {payload.profiles.length > 0 ? (
        <section className={styles.group} aria-label={t.search.profilesGroup}>
          <h2 className={styles.groupTitle}>{t.search.profilesGroup}</h2>
          <ul className={styles.resultList}>
            {payload.profiles.map((profile) => (
              <li key={profile.username}>
                <Link
                  href={`/u/${encodeURIComponent(profile.username)}`}
                  className={styles.resultCard}
                >
                  {profile.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={profile.avatarUrl}
                      alt=""
                      className={styles.profileAvatarImg}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <span className={`${styles.profileAvatar} mono`} aria-hidden="true">
                      {profile.initials}
                    </span>
                  )}
                  <span className={styles.resultBody}>
                    <span className={styles.resultTitle}>{profile.displayName}</span>
                    <span className={styles.resultMeta}>
                      <span>u/{profile.username}</span>
                      <span aria-hidden="true">·</span>
                      <span>{profile.regionHint}</span>
                      <span aria-hidden="true">·</span>
                      <span className="mono">
                        {profile.reportCount} {t.search.profileReports}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {payload.regions.length > 0 ? (
        <section className={styles.group} aria-label={t.search.regionsGroup}>
          <h2 className={styles.groupTitle}>{t.search.regionsGroup}</h2>
          <ul className={styles.resultList}>
            {payload.regions.map((region) => (
              <li key={region.slug}>
                <Link href={`/daerah/${region.slug}`} className={styles.resultCard}>
                  <span className={styles.resultBody}>
                    <span className={styles.resultTitle}>{region.displayName}</span>
                    <span className={styles.resultMeta}>
                      <span className="mono">
                        {region.activeReports} {t.search.activeReports}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {payload.categories.length > 0 ? (
        <section className={styles.group} aria-label={t.search.categoriesGroup}>
          <h2 className={styles.groupTitle}>{t.search.categoriesGroup}</h2>
          <ul className={styles.resultList}>
            {payload.categories.map((category) => (
              <li key={category.slug}>
                <Link href={`/?kategori=${category.slug}`} className={styles.resultCard}>
                  <span className={styles.catBadge} aria-hidden="true">
                    #
                  </span>
                  <span className={styles.resultBody}>
                    <span className={styles.resultTitle}>
                      {t.categories[category.slug] ?? category.name}
                    </span>
                    <span className={styles.resultMeta}>
                      <span className="mono">{t.feed.resultsCount(category.count)}</span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
