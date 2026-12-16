'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  Button,
  Card,
  SelectField,
  SubtleBox,
  TextAreaField,
  TextField,
} from '@/components/ui/Primitives';
import type { ReportFeedItem } from '@/features/reports/types';
import { FACILITY_CATEGORIES, WEST_JAVA_REGIONS } from '@/lib/constants';
import { useDummyUser } from '@/lib/dummy-auth';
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
  const { t } = useI18n();

  const defaultRegion = initialRegionSlug || prefs.homeRegionSlug || 'kota-bandung';

  const [title, setTitle] = useState('');
  const [regionSlug, setRegionSlug] = useState(defaultRegion);
  const [categorySlug, setCategorySlug] = useState('jalan-trotoar');
  const [districtName, setDistrictName] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<UploadedPhotoDraft[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [recoveredDraft, setRecoveredDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<ReportFeedItem[]>([]);
  const hydratedRef = useRef(false);

  // Restore saved local draft on mount (safety net against accidental refresh/disconnect)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<DraftPayload>;
          if (parsed.title || parsed.body) {
            if (parsed.title) setTitle(parsed.title);
            if (!initialRegionSlug && parsed.regionSlug) setRegionSlug(parsed.regionSlug);
            if (parsed.categorySlug) setCategorySlug(parsed.categorySlug);
            if (parsed.districtName) setDistrictName(parsed.districtName);
            if (parsed.locationLabel) setLocationLabel(parsed.locationLabel);
            if (parsed.body) setBody(parsed.body);
            setRecoveredDraft(true);
          }
        }
      } catch {
        // Ignore storage error
      } finally {
        hydratedRef.current = true;
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialRegionSlug]);

  // Debounced draft autosave
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (!title.trim() && !body.trim() && !locationLabel.trim()) return;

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
        localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
        setDraftSavedAt(
          new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
        );
      } catch {
        // Ignore quota error
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [body, categorySlug, districtName, locationLabel, regionSlug, title]);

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
    setBody('');
    setRecoveredDraft(false);
    setDraftSavedAt(null);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Ignore
    }
  };

  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    if (!user) {
      pushToast(t.auth.loginRequiredReport, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      event.target.value = '';
      return;
    }

    const remainingSlots = Math.max(0, 3 - photos.length);
    const batch = Array.from(files).slice(0, remainingSlots);
    if (batch.length === 0) {
      pushToast('Maksimal 3 foto per laporan.', 'accent');
      event.target.value = '';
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
          pushToast(data.error ?? 'Gagal mengunggah foto.', 'accent');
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
      pushToast('Gagal menghubungi server upload.', 'accent');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    if (!user) {
      pushToast(t.auth.loginRequiredReport, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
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
        pushToast(data.error ?? 'Gagal menerbitkan laporan.', 'accent');
        return;
      }
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // Ignore
      }
      pushToast('Laporan berhasil diterbitkan!');
      router.push(`/laporan/${data.id}`);
      router.refresh();
    } catch {
      pushToast('Koneksi bermasalah. Draft Anda tetap tersimpan lokal.', 'accent');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.reportForm.pageTitle}</h1>
        <p className={styles.subtitle}>{t.reportForm.pageSubtitle}</p>
      </header>

      <SubtleBox className={styles.privacyBanner}>
        <strong className={styles.privacyTitle}>{t.reportForm.privacyTitle}</strong>
        <p className={styles.privacyBody}>{t.reportForm.privacyBody}</p>
      </SubtleBox>

      {recoveredDraft ? (
        <div className={styles.draftBanner} role="status">
          <span>{t.reportForm.draftRecovered}</span>
          <Button variant="ghost" size="sm" onClick={discardDraft}>
            {t.reportForm.discardDraft}
          </Button>
        </div>
      ) : null}

      {duplicates.length > 0 ? (
        <Card className={styles.duplicateCard}>
          <h2 className={styles.duplicateTitle}>{t.reportForm.duplicateTitle}</h2>
          <p className={styles.duplicateHint}>{t.reportForm.duplicateHint}</p>
          <ul className={styles.duplicateList}>
            {duplicates.map((dup) => (
              <li key={dup.id} className={styles.duplicateItem}>
                <div className={styles.dupText}>
                  <span className={styles.dupTitle}>{dup.title}</span>
                  <span className={`${styles.dupMeta} mono`}>
                    {dup.regionDisplayName} · ▲ {dup.voteCount} · {t.status[dup.status]}
                  </span>
                </div>
                <Link href={`/laporan/${dup.id}`} className={styles.dupLink}>
                  {t.reportForm.duplicateAction} →
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.formMeta}>
            <span className={`${styles.authorStatus} mono`}>
              {user ? `@${user.username} (${user.role})` : t.reportForm.mustSignInHint}
            </span>
            {draftSavedAt ? (
              <span className={`${styles.draftTime} mono`}>
                {t.reportForm.draftSaved} · {draftSavedAt}
              </span>
            ) : null}
          </div>

          <TextField
            id="report-title"
            label={t.reportForm.fieldTitle}
            placeholder={t.reportForm.fieldTitlePlaceholder}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            minLength={8}
            maxLength={160}
            required
          />

          <div className={styles.rowTwo}>
            <SelectField
              id="report-region"
              label={t.reportForm.fieldRegion}
              value={regionSlug}
              onChange={(event) => setRegionSlug(event.target.value)}
            >
              {WEST_JAVA_REGIONS.map((region) => (
                <option key={region.slug} value={region.slug}>
                  {region.displayName}
                </option>
              ))}
            </SelectField>

            <SelectField
              id="report-category"
              label={t.reportForm.fieldCategory}
              value={categorySlug}
              onChange={(event) => setCategorySlug(event.target.value)}
            >
              {FACILITY_CATEGORIES.map((category) => (
                <option key={category.slug} value={category.slug}>
                  {t.categories[category.slug]}
                </option>
              ))}
            </SelectField>
          </div>

          <div className={styles.rowTwo}>
            <TextField
              id="report-district"
              label={t.reportForm.fieldDistrict}
              placeholder={t.reportForm.fieldDistrictPlaceholder}
              value={districtName}
              onChange={(event) => setDistrictName(event.target.value)}
              maxLength={80}
            />

            <TextField
              id="report-location"
              label={t.reportForm.fieldLocation}
              placeholder={t.reportForm.fieldLocationPlaceholder}
              hint={t.reportForm.fieldLocationHint}
              value={locationLabel}
              onChange={(event) => setLocationLabel(event.target.value)}
              maxLength={140}
            />
          </div>

          <TextAreaField
            id="report-body"
            label={t.reportForm.fieldBody}
            placeholder={t.reportForm.fieldBodyPlaceholder}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            minLength={15}
            maxLength={4000}
            required
          />

          <div className={styles.uploadBox}>
            <label htmlFor="report-photos" className={styles.uploadLabel}>
              {t.reportForm.fieldPhotos}
            </label>
            <input
              id="report-photos"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={uploading || photos.length >= 3}
              onChange={handlePhotoUpload}
              className={styles.fileInput}
            />
            <span className={styles.uploadHint}>
              {uploading ? t.reportForm.uploadingPhoto : t.reportForm.fieldPhotosHint}
            </span>

            {photos.length > 0 ? (
              <div className={styles.previewGrid}>
                {photos.map((photo, idx) => (
                  <div key={photo.storagePath} className={styles.previewCard}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.thumbPath}
                      alt={`Pratinjau foto ${idx + 1}`}
                      className={styles.previewImg}
                    />
                    <span className={`${styles.exifTag} mono`}>EXIF bersih</span>
                    <button
                      type="button"
                      className={styles.removePhotoBtn}
                      onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={t.reportForm.removePhoto}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className={styles.submitRow}>
            {!user ? (
              <Button
                variant="secondary"
                onClick={() => window.dispatchEvent(new Event('kfj-open-auth'))}
              >
                {t.auth.signIn}
              </Button>
            ) : null}
            <Button type="submit" variant="brand" disabled={submitting || uploading}>
              {submitting ? t.reportForm.submittingButton : t.reportForm.submitButton}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
