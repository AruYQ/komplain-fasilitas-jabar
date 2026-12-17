'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Primitives';
import type { ReportFeedItem } from '@/features/reports/types';
import { FACILITY_CATEGORIES, WEST_JAVA_REGIONS } from '@/lib/constants';
import { scopedStorageKey, useDummyUser } from '@/lib/dummy-auth';
import { useI18n, usePreferences } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './CreateReportForm.module.css';

interface UploadedPhotoDraft {
  storagePath: string;
  thumbPath: string;
  blurDataUrl?: string;
}

interface DraftPayload {
  title: string;
  regionSlug: string;
  categorySlug: string;
  districtName: string;
  locationLabel: string;
  body: string;
}

const DRAFT_KEY = 'kfj-report-draft-v1';

export function CreateReportForm({ initialRegionSlug }: { initialRegionSlug?: string }) {
  const router = useRouter();
  const user = useDummyUser();
  const prefs = usePreferences();
  const { locale, t } = useI18n();

  const defaultRegion = initialRegionSlug || prefs.homeRegionSlug || 'kota-bandung';

  const [title, setTitle] = useState('');
  const [regionSlug, setRegionSlug] = useState(defaultRegion);
  const [categorySlug, setCategorySlug] = useState('jalan-trotoar');
  const [districtName, setDistrictName] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [showLocationFields, setShowLocationFields] = useState(false);
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<UploadedPhotoDraft[]>([]);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [recoveredDraft, setRecoveredDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<ReportFeedItem[]>([]);
  // Draft autosave is scoped per account (guests get their own scope), so
  // switching accounts never inherits another account's draft.
  const draftKey = scopedStorageKey(DRAFT_KEY, user?.id ?? null);
  const hydratedScopeRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const consentCheckboxRef = useRef<HTMLInputElement | null>(null);

  // Restore this account's saved draft (safety net against refresh).
  // Runs again whenever the account scope changes: the form resets first,
  // then only the new scope's draft is restored.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        // Legacy unscoped draft has no known owner; never inherit it.
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // Ignore storage error
      }
      setTitle('');
      setRegionSlug(defaultRegion);
      setCategorySlug('jalan-trotoar');
      setDistrictName('');
      setLocationLabel('');
      setShowLocationFields(false);
      setBody('');
      setPhotos([]);
      setConsentAccepted(false);
      setConsentError(false);
      setRecoveredDraft(false);
      setDraftSavedAt(null);
      setDuplicates([]);
      try {
        const raw = localStorage.getItem(draftKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<DraftPayload>;
          if (parsed.title || parsed.body) {
            if (parsed.title) setTitle(parsed.title);
            if (!initialRegionSlug && parsed.regionSlug) setRegionSlug(parsed.regionSlug);
            if (parsed.categorySlug) setCategorySlug(parsed.categorySlug);
            if (parsed.districtName) {
              setDistrictName(parsed.districtName);
              setShowLocationFields(true);
            }
            if (parsed.locationLabel) {
              setLocationLabel(parsed.locationLabel);
              setShowLocationFields(true);
            }
            if (parsed.body) setBody(parsed.body);
            setRecoveredDraft(true);
          }
        }
      } catch {
        // Ignore storage error
      } finally {
        hydratedScopeRef.current = draftKey;
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // defaultRegion is derived from initialRegionSlug/home preference.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, initialRegionSlug]);

  // Debounced draft autosave, only into the current account's scope and
  // only after that scope's draft has been restored (no cross-account leak
  // while the session is still resolving).
  useEffect(() => {
    if (hydratedScopeRef.current !== draftKey) return;
    if (!title.trim() && !body.trim() && !locationLabel.trim() && !districtName.trim()) {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore storage error
      }
      return;
    }

    const timer = window.setTimeout(() => {
      try {
        const payload: DraftPayload = {
          title,
          regionSlug,
          categorySlug,
          districtName,
          locationLabel,
          body,
        };
        localStorage.setItem(draftKey, JSON.stringify(payload));
        setDraftSavedAt(
          new Date().toLocaleTimeString(locale === 'en' ? 'en-US' : 'id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        );
      } catch {
        // Ignore quota error
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [body, categorySlug, districtName, draftKey, locale, locationLabel, regionSlug, title]);

  // Smart duplicate check (FixMyStreet / SeeClickFix pattern)
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          daerah: regionSlug,
          kategori: categorySlug,
          q: title.trim(),
        });
        const res = await fetch(`/api/reports/duplicates?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { items: ReportFeedItem[] };
          setDuplicates(data.items);
        }
      } catch {
        // Ignore abort
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [categorySlug, regionSlug, title]);

  const discardDraft = () => {
    setTitle('');
    setDistrictName('');
    setLocationLabel('');
    setShowLocationFields(false);
    setBody('');
    setConsentAccepted(false);
    setConsentError(false);
    setRecoveredDraft(false);
    setDraftSavedAt(null);
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // Ignore
    }
  };

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    if (!user) {
      pushToast(t.auth.loginRequiredReport, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }

    const remainingSlots = Math.max(0, 3 - photos.length);
    const batch = files.slice(0, remainingSlots);
    if (batch.length === 0) {
      pushToast(
        locale === 'en' ? 'Maximum 3 photos per report.' : 'Maksimal 3 foto per laporan.',
        'accent',
      );
      return;
    }

    setUploading(true);
    try {
      for (const file of batch) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('kind', 'awal');
        const res = await fetch('/api/upload', { method: 'POST', body: fd });
        const data = (await res.json()) as UploadedPhotoDraft & { error?: string };
        if (!res.ok) {
          pushToast(
            data.error ?? (locale === 'en' ? 'Failed to upload photo.' : 'Gagal mengunggah foto.'),
            'accent',
          );
          continue;
        }
        setPhotos((prev) => [
          ...prev,
          {
            storagePath: data.storagePath,
            thumbPath: data.thumbPath,
            blurDataUrl: data.blurDataUrl,
          },
        ]);
      }
    } catch {
      pushToast(
        locale === 'en' ? 'Could not reach upload server.' : 'Gagal menghubungi server upload.',
        'accent',
      );
    } finally {
      setUploading(false);
    }
  };

  const handlePhotoInputChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      await uploadFiles(files);
    }
    event.target.value = '';
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    if (!uploading && photos.length < 3) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent) => {
    event.preventDefault();
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = async (event: React.DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    if (!user) {
      pushToast(t.auth.loginRequiredReport, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }
    if (uploading || photos.length >= 3) return;
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      await uploadFiles(event.dataTransfer.files);
    }
  };

  const openFilePicker = () => {
    if (!user) {
      pushToast(t.auth.loginRequiredReport, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }
    if (uploading || photos.length >= 3) return;
    fileInputRef.current?.click();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    if (!user) {
      pushToast(t.auth.loginRequiredReport, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }

    if (!consentAccepted) {
      setConsentError(true);
      pushToast(
        locale === 'en'
          ? 'Please agree to the Terms & Conditions and Privacy Policy before publishing.'
          : 'Centang pernyataan faktual & persetujuan Syarat & Ketentuan serta Kebijakan Privasi terlebih dahulu.',
        'accent',
      );
      consentCheckboxRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          body,
          regionSlug,
          categorySlug,
          districtName,
          locationLabel,
          photos,
        }),
      });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) {
        pushToast(
          data.error ??
            (locale === 'en' ? 'Failed to publish report.' : 'Gagal menerbitkan laporan.'),
          'accent',
        );
        return;
      }
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore
      }
      pushToast(
        locale === 'en' ? 'Report published successfully!' : 'Laporan berhasil diterbitkan!',
      );
      router.push(`/laporan/${data.id}`);
      router.refresh();
    } catch {
      pushToast(
        locale === 'en'
          ? 'Connection issue. Your draft remains saved locally.'
          : 'Koneksi bermasalah. Draft Anda tetap tersimpan lokal.',
        'accent',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const hasOptionalLocation = Boolean(districtName.trim() || locationLabel.trim());
  const privacyMicroNote =
    locale === 'en'
      ? 'EXIF/GPS auto-stripped · Avoid phone numbers or home addresses'
      : 'EXIF/GPS dihapus otomatis · Jangan tulis nomor HP/alamat rumah';
  const dropzoneLabel = uploading
    ? t.reportForm.uploadingPhoto
    : locale === 'en'
      ? 'Add photos (max 3)'
      : 'Tambah foto (maks. 3)';
  const exifPillText = locale === 'en' ? 'EXIF clean' : 'EXIF bersih';

  return (
    <section className={styles.composerSurface} aria-labelledby="composer-heading">
      <header className={styles.headerRow}>
        <h1 id="composer-heading" className={styles.title}>
          {t.reportForm.pageTitle}
        </h1>
        {draftSavedAt ? (
          <span className={`${styles.draftIndicator} mono`} role="status">
            <span className={styles.draftDot} aria-hidden="true" />
            {locale === 'en' ? 'Draft saved' : 'Draft tersimpan'} · {draftSavedAt}
          </span>
        ) : null}
      </header>

      {!user ? (
        <div className={styles.guestViewBanner} role="status">
          <span>
            {locale === 'en'
              ? 'View-only mode — sign in to upload photos and publish a report.'
              : 'Mode lihat saja — silakan masuk terlebih dahulu untuk mengunggah foto dan menerbitkan laporan.'}
          </span>
          <div className={styles.guestViewLinks}>
            <Link href="/masuk" className={styles.guestLoginLink}>
              {t.auth.signIn}
            </Link>
            <Link href="/daftar" className={styles.guestSignupLink}>
              {locale === 'en' ? 'Sign up' : 'Daftar'}
            </Link>
          </div>
        </div>
      ) : null}

      {recoveredDraft ? (
        <div className={styles.draftBanner} role="status">
          <span>{t.reportForm.draftRecovered}</span>
          <button type="button" className={styles.discardBtn} onClick={discardDraft}>
            {t.reportForm.discardDraft}
          </button>
        </div>
      ) : null}

      <form className={styles.form} onSubmit={handleSubmit}>
        {/* Shreddit-style inline Region & Category pill selectors */}
        <div className={styles.pillRow}>
          <div className={styles.selectPill}>
            <svg
              className={styles.pillIcon}
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 21s-6-5.4-6-11a6 6 0 1 1 12 0c0 5.6-6 11-6 11Z" />
              <circle cx="12" cy="10" r="2.2" />
            </svg>
            <select
              id="report-region"
              aria-label={t.reportForm.fieldRegion}
              className={styles.pillSelect}
              value={regionSlug}
              onChange={(event) => setRegionSlug(event.target.value)}
            >
              {WEST_JAVA_REGIONS.map((region) => (
                <option key={region.slug} value={region.slug}>
                  {region.displayName}
                </option>
              ))}
            </select>
            <svg
              className={styles.pillChevron}
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </div>

          <div className={styles.selectPill}>
            <svg
              className={styles.pillIcon}
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 7h16M4 12h10M4 17h7" />
            </svg>
            <select
              id="report-category"
              aria-label={t.reportForm.fieldCategory}
              className={styles.pillSelect}
              value={categorySlug}
              onChange={(event) => setCategorySlug(event.target.value)}
            >
              {FACILITY_CATEGORIES.map((category) => (
                <option key={category.slug} value={category.slug}>
                  {t.categories[category.slug]}
                </option>
              ))}
            </select>
            <svg
              className={styles.pillChevron}
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </div>
        </div>

        {/* Title input with subtle inline character counter */}
        <div className={styles.titleWrap}>
          <input
            id="report-title"
            type="text"
            className={styles.titleInput}
            aria-label={t.reportForm.fieldTitle}
            placeholder={t.reportForm.fieldTitlePlaceholder}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            minLength={8}
            maxLength={160}
            required
          />
          <span
            className={`${styles.charCounter} mono ${title.length >= 145 ? styles.charCounterWarn : ''}`}
            aria-live="polite"
          >
            {title.length}/160
          </span>
        </div>

        {/* Compact inline Similar Reports strip */}
        {duplicates.length > 0 ? (
          <div
            className={styles.duplicateStrip}
            role="region"
            aria-label={t.reportForm.duplicateTitle}
          >
            <div className={styles.duplicateHeader}>
              <span className={styles.duplicateDot} aria-hidden="true" />
              <span className={styles.duplicateCount}>
                {locale === 'en'
                  ? `${duplicates.length} similar reports`
                  : `${duplicates.length} laporan serupa`}
              </span>
            </div>
            <ul className={styles.duplicateList}>
              {duplicates.slice(0, 3).map((dup) => (
                <li key={dup.id} className={styles.duplicateRow}>
                  <span className={styles.dupTitle}>{dup.title}</span>
                  <span className={`${styles.dupVotes} mono`}>▲ {dup.voteCount}</span>
                  <Link href={`/laporan/${dup.id}`} className={styles.dupAction}>
                    {locale === 'en' ? 'Endorse' : 'Kuatkan'} →
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Description textarea */}
        <textarea
          id="report-body"
          className={styles.bodyInput}
          aria-label={t.reportForm.fieldBody}
          placeholder={t.reportForm.fieldBodyPlaceholder}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          minLength={15}
          maxLength={4000}
          rows={4}
          required
        />

        {/* Collapsible optional district / landmark fields */}
        <div className={styles.locationBlock}>
          <button
            type="button"
            className={`${styles.locationToggle} ${hasOptionalLocation ? styles.locationToggleFilled : ''}`}
            onClick={() => setShowLocationFields((prev) => !prev)}
            aria-expanded={showLocationFields}
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {showLocationFields ? <path d="M5 12h14" /> : <path d="M12 5v14M5 12h14" />}
            </svg>
            <span>
              {showLocationFields
                ? locale === 'en'
                  ? 'Hide district / landmark'
                  : 'Sembunyikan kecamatan / patokan'
                : locale === 'en'
                  ? 'Add district / landmark'
                  : 'Tambah kecamatan / patokan'}
            </span>
            {!showLocationFields && hasOptionalLocation ? (
              <span className={styles.locationSummary}>
                {[districtName.trim(), locationLabel.trim()].filter(Boolean).join(' · ')}
              </span>
            ) : null}
          </button>

          {showLocationFields ? (
            <div className={styles.locationGrid}>
              <input
                id="report-district"
                type="text"
                className={styles.compactInput}
                aria-label={t.reportForm.fieldDistrict}
                placeholder={t.reportForm.fieldDistrictPlaceholder}
                value={districtName}
                onChange={(event) => setDistrictName(event.target.value)}
                maxLength={80}
              />
              <input
                id="report-location"
                type="text"
                className={styles.compactInput}
                aria-label={t.reportForm.fieldLocation}
                placeholder={t.reportForm.fieldLocationPlaceholder}
                value={locationLabel}
                onChange={(event) => setLocationLabel(event.target.value)}
                maxLength={140}
              />
            </div>
          ) : null}
        </div>

        {/* Visual Drag-and-Drop Photo Dropzone + 1-line shield privacy micro-note */}
        <div className={styles.mediaSection}>
          <input
            ref={fileInputRef}
            id="report-photos"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={uploading || photos.length >= 3}
            onChange={handlePhotoInputChange}
            className={styles.hiddenFileInput}
            tabIndex={-1}
          />

          {photos.length === 0 ? (
            <button
              type="button"
              className={`${styles.dropzone} ${isDragging ? styles.dropzoneDragging : ''}`}
              onClick={openFilePicker}
              onDragOver={handleDragOver}
              onDragEnter={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              disabled={uploading}
            >
              <span className={styles.dropzoneIcon} aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="22"
                  height="22"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
                  <circle cx="12" cy="13" r="3.2" />
                </svg>
              </span>
              <span className={styles.dropzoneTitle}>{dropzoneLabel}</span>
              <span className={styles.dropzoneSub}>
                {locale === 'en'
                  ? 'Drag & drop or click · JPG, PNG, WebP'
                  : 'Tarik & lepas atau klik · JPG, PNG, WebP'}
              </span>
            </button>
          ) : (
            <div
              className={`${styles.previewGrid} ${isDragging ? styles.previewGridDragging : ''}`}
              onDragOver={handleDragOver}
              onDragEnter={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {photos.map((photo, idx) => (
                <div
                  key={photo.storagePath}
                  className={styles.previewCard}
                  style={
                    photo.blurDataUrl
                      ? { backgroundImage: `url(${photo.blurDataUrl})`, backgroundSize: 'cover' }
                      : undefined
                  }
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.thumbPath}
                    alt={locale === 'en' ? `Photo preview ${idx + 1}` : `Pratinjau foto ${idx + 1}`}
                    className={styles.previewImg}
                  />
                  <span className={`${styles.exifPill} mono`}>{exifPillText}</span>
                  <button
                    type="button"
                    className={styles.removePhotoBtn}
                    onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={t.reportForm.removePhoto}
                  >
                    ×
                  </button>
                </div>
              ))}

              {photos.length < 3 ? (
                <button
                  type="button"
                  className={styles.addMoreTile}
                  onClick={openFilePicker}
                  disabled={uploading}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                  <span className="mono">{photos.length}/3</span>
                </button>
              ) : null}
            </div>
          )}

          <p className={styles.privacyLine}>
            <svg
              className={styles.shieldIcon}
              viewBox="0 0 24 24"
              width="13"
              height="13"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>{privacyMicroNote}</span>
          </p>
        </div>

        {/* Mandatory Legal & Privacy Consent */}
        <div className={`${styles.consentBox} ${consentError ? styles.consentBoxError : ''}`}>
          <label className={styles.consentLabel} htmlFor="report-consent">
            <input
              ref={consentCheckboxRef}
              id="report-consent"
              type="checkbox"
              className={styles.consentCheckbox}
              checked={consentAccepted}
              aria-required="true"
              aria-invalid={consentError || undefined}
              onChange={(event) => {
                const checked = event.target.checked;
                setConsentAccepted(checked);
                if (checked) {
                  setConsentError(false);
                }
              }}
            />
            <span className={styles.consentText}>
              {locale === 'en' ? (
                <>
                  I confirm this report is factual, does not expose KTP/ID cards, faces, license
                  plates, or personal phone numbers, and I agree to the{' '}
                  <Link
                    href="/syarat"
                    className={styles.consentLink}
                    onClick={(event) => event.stopPropagation()}
                  >
                    Terms &amp; Conditions
                  </Link>{' '}
                  and{' '}
                  <Link
                    href="/privasi"
                    className={styles.consentLink}
                    onClick={(event) => event.stopPropagation()}
                  >
                    Privacy Policy
                  </Link>
                  .
                </>
              ) : (
                <>
                  Saya menyatakan laporan ini faktual, tidak menampilkan KTP/wajah/plat nomor/nomor
                  HP pribadi, serta menyetujui{' '}
                  <Link
                    href="/syarat"
                    className={styles.consentLink}
                    onClick={(event) => event.stopPropagation()}
                  >
                    Syarat &amp; Ketentuan
                  </Link>{' '}
                  dan{' '}
                  <Link
                    href="/privasi"
                    className={styles.consentLink}
                    onClick={(event) => event.stopPropagation()}
                  >
                    Kebijakan Privasi
                  </Link>
                  .
                </>
              )}
            </span>
          </label>
        </div>

        {/* Footer Submit Bar */}
        <div className={styles.submitBar}>
          <div className={styles.submitLeft}>
            {!user ? (
              <button
                type="button"
                className={styles.signInInlineBtn}
                onClick={() => window.dispatchEvent(new Event('kfj-open-auth'))}
              >
                {t.auth.signIn}
              </button>
            ) : (
              <span className={styles.postingAs}>
                <span className={styles.postingDot} aria-hidden="true" />
                {user.displayName}
              </span>
            )}
          </div>
          <Button type="submit" variant="brand" disabled={submitting || uploading}>
            {submitting ? t.reportForm.submittingButton : t.reportForm.submitButton}
          </Button>
        </div>
      </form>
    </section>
  );
}
