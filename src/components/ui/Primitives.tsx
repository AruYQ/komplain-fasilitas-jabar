import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import type { ReportStatus } from '@/lib/constants';
import styles from './ui.module.css';

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function Card({
  children,
  interactive = false,
  className,
}: {
  children: ReactNode;
  interactive?: boolean;
  className?: string;
}) {
  return (
    <div className={cx(styles.card, interactive && styles.cardInteractive, className)}>
      {children}
    </div>
  );
}

export function SubtleBox({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx(styles.subtleBox, className)}>{children}</div>;
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'brand' | 'accent' | 'secondary' | 'ghost';
  size?: 'md' | 'sm';
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  const variantClass =
    variant === 'brand'
      ? styles.btnBrand
      : variant === 'accent'
        ? styles.btnAccent
        : variant === 'ghost'
          ? styles.btnGhost
          : styles.btnSecondary;

  return (
    <button
      type={type}
      className={cx(styles.btn, variantClass, size === 'sm' && styles.btnSm, className)}
      {...props}
    >
      {children}
    </button>
  );
}

const STATUS_CLASS: Record<ReportStatus, string | undefined> = {
  baru: styles.statusBaru,
  terverifikasi: styles.statusTerverifikasi,
  ditangani: styles.statusDitangani,
  selesai: styles.statusSelesai,
  disembunyikan: styles.statusDisembunyikan,
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: ReportStatus;
  label: string;
  className?: string;
}) {
  return <span className={cx(styles.badge, STATUS_CLASS[status], className)}>{label}</span>;
}

export function FlairBadge({ label, className }: { label: string; className?: string }) {
  return <span className={cx(styles.badge, styles.badgeFlair, className)}>{label}</span>;
}

export function SeedBadge({ label = 'Contoh', className }: { label?: string; className?: string }) {
  return <span className={cx(styles.badge, styles.badgeSeed, className)}>{label}</span>;
}

export function TextField({
  label,
  hint,
  id,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; id: string }) {
  return (
    <div className={styles.fieldGroup}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <input id={id} className={cx(styles.input, className)} {...props} />
      {hint ? <span className={styles.fieldHint}>{hint}</span> : null}
    </div>
  );
}

export function TextAreaField({
  label,
  hint,
  id,
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; id: string }) {
  return (
    <div className={styles.fieldGroup}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <textarea id={id} className={cx(styles.input, styles.textarea, className)} {...props} />
      {hint ? <span className={styles.fieldHint}>{hint}</span> : null}
    </div>
  );
}

export function SelectField({
  label,
  hint,
  id,
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; id: string }) {
  return (
    <div className={styles.fieldGroup}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <select id={id} className={cx(styles.input, styles.select, className)} {...props}>
        {children}
      </select>
      {hint ? <span className={styles.fieldHint}>{hint}</span> : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <section className={styles.stateBox} aria-label={title}>
      <h3 className={styles.stateTitle}>{title}</h3>
      <p className={styles.stateBody}>{description}</p>
      {action}
    </section>
  );
}

export function ErrorState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <section className={styles.stateBox} role="alert" aria-label={title}>
      <h3 className={cx(styles.stateTitle, styles.stateErrorTitle)}>{title}</h3>
      <p className={styles.stateBody}>{description}</p>
      {action}
    </section>
  );
}
