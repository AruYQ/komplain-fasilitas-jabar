'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, TextAreaField, TextField } from '@/components/ui/Primitives';
import type { ReportContent } from '@/features/reports/types';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './ReportDetailView.module.css';

export function ReportEditDialog({
  report,
  onClose,
  onSaved,
}: {
  report: ReportContent & { id: string };
  onClose: () => void;
  onSaved: (content: ReportContent) => void;
}) {
  const { t } = useI18n();
  const labels = t.reportEdit;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const savingRef = useRef(false);
  const [original] = useState(report);
  const [title, setTitle] = useState(report.title);
  const [body, setBody] = useState(report.body);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/reports/${encodeURIComponent(original.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body, expectedUpdatedAt: original.updatedAt }),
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
      <form className={styles.editForm} onSubmit={save} aria-busy={saving}>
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
        {error ? (
          <p className={styles.editError} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.editActions}>
          <Button disabled={saving} onClick={() => dialogRef.current?.close()}>
            {labels.cancel}
          </Button>
          <Button
            variant="brand"
            type="submit"
            disabled={saving || (title.trim() === original.title && body.trim() === original.body)}
          >
            {saving ? labels.saving : labels.save}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
