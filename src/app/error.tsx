'use client';

import { Button, ErrorState } from '@/components/ui/Primitives';
import { useI18n } from '@/lib/preferences-store';

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useI18n();

  return (
    <ErrorState
      title={t.errors.genericTitle}
      description={error.message || t.errors.genericBody}
      action={
        <Button variant="brand" onClick={reset}>
          {t.errors.retry}
        </Button>
      }
    />
  );
}
