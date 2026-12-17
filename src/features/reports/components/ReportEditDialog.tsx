'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, TextAreaField, TextField } from '@/components/ui/Primitives';
import type { ReportContent } from '@/features/reports/types';
import { resolveApiErrorMessage } from '@/lib/api-error';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import photoStyles from './CreateReportForm.module.css';
import styles from './ReportDetailView.module.css';

interface EditablePhoto {
  storagePath: string;
  thumbPath: string;
  blurDataUrl?: string;
  /** What the preview <img> shows (signed URL for fresh uploads). */
  previewSrc: string;
}

const MAX_PHOTOS = 3;

export function ReportEditDialog({
  report,
  onClose,
  onSaved,
}: {
  report: ReportContent & { id: string };
  onClose: () => void;
  onSaved: (content: ReportContent) => void;
}) {
  const { locale, t } = useI18n();
  const labels = t.reportEdit;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const savingRef = useRef(false);
  const uploadingRef = useRef(false);
  const [original] = useState(report);
  const [title, setTitle] = useState(report.title);
  const [body, setBody] = useState(report.body);
  // Only the initial ('awal') photos are editable here; proof/follow-up
  // photos belong to moderation status changes and stay untouched.
  const [originalPhotos] = useState<EditablePhoto[]>(() =>
    report.photos
      .filter((photo) => photo.kind === 'awal')
      .map((photo) => ({
        storagePath: photo.storagePath,
        thumbPath: photo.thumbPath,
        blurDataUrl: photo.blurDataUrl,
        previewSrc: photo.thumbPath,
      })),
  );
  const [photos, setPhotos] = useState<EditablePhoto[]>(originalPhotos);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const photosChanged =
    photos.length !== originalPhotos.length ||
    photos.some((photo, index) => photo.storagePath !== originalPhotos[index]?.storagePath);
  const unchanged =
    title.trim() === original.title && body.trim() === original.body && !photosChanged;

  // Same upload path as CreateReportForm: /api/upload validates format and
  // size, strips EXIF, and registers the upload; it is only claimed for
  // this report when the edit is saved. Cancelling leaves the registered
  // upload unused, so orphan GC removes it and the report is untouched.
  async function uploadFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0 || uploadingRef.current || savingRef.current) return;
    const batch = files.slice(0, Math.max(0, MAX_PHOTOS - photos.length));
    if (batch.length === 0) {
      pushToast(labels.maxPhotos, 'accent');
      return;
    }
    uploadingRef.current = true;
    setUploading(true);
    try {
      for (const file of batch) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('kind', 'awal');
        const response = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = (await response.json()) as {
          storagePath?: string;
          thumbPath?: string;
          signedThumbUrl?: string | null;
          blurDataUrl?: string;
          error?: string;
          code?: string;
        };
        if (!response.ok || !data.storagePath || !data.thumbPath) {
          pushToast(resolveApiErrorMessage(data, locale, labels.uploadFailed), 'accent');
          continue;
        }
        const uploaded: EditablePhoto = {
          storagePath: data.storagePath,
          thumbPath: data.thumbPath,
          blurDataUrl: data.blurDataUrl,
          previewSrc: data.signedThumbUrl ?? data.thumbPath,
        };
        setPhotos((prev) =>
          prev.length >= MAX_PHOTOS ||
          prev.some((photo) => photo.storagePath === uploaded.storagePath)
            ? prev
            : [...prev, uploaded],
        );
      }
    } catch {
      pushToast(labels.uploadFailed, 'accent');
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || uploadingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/reports/${encodeURIComponent(original.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          body,
          expectedUpdatedAt: original.updatedAt,
          // null = photos unchanged; otherwise the desired final set.
          photos: photosChanged
            ? photos.map((photo) => ({
                storagePath: photo.storagePath,
                thumbPath: photo.thumbPath,
                blurDataUrl: photo.blurDataUrl,
              }))
            : null,
        }),
      });
      if (!response.ok) {
        const messages: Record<number, string> = {
          400: labels.invalid,
          401: labels.forbidden,
          403: labels.forbidden,
          404: labels.forbidden,
          409: labels.conflict,
          422: labels.sensitive,
          429: labels.limited,
        };
        setError(messages[response.status] ?? labels.unavailable);
        return;
      }

      const content = (await response.json()) as ReportContent;
      onSaved(content);
      pushToast(labels.success);
      dialogRef.current?.close();
    } catch {
      setError(labels.unavailable);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const busy = saving || uploading;

  return (
    <dialog
      ref={dialogRef}
      className={styles.editDialog}
      aria-labelledby="report-edit-heading"
      onClose={onClose}
      onCancel={(event) => {
        if (savingRef.current) event.preventDefault();
      }}
    >
      <form className={styles.editForm} onSubmit={save} aria-busy={busy}>
        <h2 id="report-edit-heading">{labels.title}</h2>
        <TextField
          id="edit-report-title"
          label={t.reportForm.fieldTitle}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          minLength={8}
          maxLength={160}
          required
          disabled={saving}
        />
        <TextAreaField
          id="edit-report-body"
          label={t.reportForm.fieldBody}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          minLength={15}
          maxLength={4000}
          rows={6}
          required
          disabled={saving}
        />
        <div className={styles.editPhotoSection}>
          <span className={styles.editPhotoLabel} id="edit-report-photos-label">
            {labels.photos} ({photos.length}/{MAX_PHOTOS})
          </span>
          <input
            ref={fileInputRef}
            id="edit-report-photos"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={busy || photos.length >= MAX_PHOTOS}
            onChange={(event) => {
              if (event.target.files && event.target.files.length > 0) {
                void uploadFiles(event.target.files);
              }
              event.target.value = '';
            }}
            className={photoStyles.hiddenFileInput}
            tabIndex={-1}
            aria-labelledby="edit-report-photos-label"
          />
          <div className={photoStyles.previewGrid}>
            {photos.map((photo, index) => (
              <div
                key={photo.storagePath}
                className={photoStyles.previewCard}
                style={
                  photo.blurDataUrl
                    ? { backgroundImage: `url(${photo.blurDataUrl})`, backgroundSize: 'cover' }
                    : undefined
                }
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.previewSrc}
                  alt={`${labels.photoPreview} ${index + 1}`}
                  className={photoStyles.previewImg}
                />
                <button
                  type="button"
                  className={photoStyles.removePhotoBtn}
                  onClick={() =>
                    setPhotos((prev) =>
                      prev.filter((item) => item.storagePath !== photo.storagePath),
                    )
                  }
                  aria-label={`${t.reportForm.removePhoto} ${index + 1}`}
                  disabled={busy}
                >
                  ×
                </button>
              </div>
            ))}
            {photos.length < MAX_PHOTOS ? (
              <button
                type="button"
                className={photoStyles.addMoreTile}
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
                <span>{uploading ? labels.uploadingPhoto : labels.addPhoto}</span>
                <span className="mono">
                  {photos.length}/{MAX_PHOTOS}
                </span>
              </button>
            ) : null}
          </div>
          <p className={photoStyles.privacyLine}>{labels.photoHint}</p>
          {photosChanged ? <p className={styles.editPhotoNote}>{labels.photoResetNote}</p> : null}
        </div>
        {error ? (
          <p className={styles.editError} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.editActions}>
          <Button disabled={saving} onClick={() => dialogRef.current?.close()}>
            {t.common.cancel}
          </Button>
          <Button variant="brand" type="submit" disabled={busy || unchanged}>
            {saving ? labels.saving : t.common.saveChanges}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
