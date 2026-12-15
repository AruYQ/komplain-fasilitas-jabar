import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { STATUS_SHORT_LABELS, type ReportStatus } from '@/lib/constants';
import styles from './ui.module.css';

function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export function MorphismCard({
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

export function WellBox({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx(styles.well, className)}>{children}</div>;
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
}

export function Button({
  variant = 'secondary',
  className,
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  const variantClass =
    variant === 'primary'
      ? styles.btnPrimary
      : variant === 'ghost'
        ? styles.btnGhost
        : styles.btnSecondary;

  return (
    <button type={type} className={cx(styles.btn, variantClass, className)} {...props}>
      {children}
    </button>
  );
}

export function IconWell({
  children,
  round = false,
  interactive = false,
  pressed = false,
  className,
}: {
  children: ReactNode;
  round?: boolean;
  interactive?: boolean;
  pressed?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cx(
        styles.iconWell,
        round && styles.iconWellRound,
        interactive && styles.iconWellInteractive,
        pressed && styles.iconWellPressed,
        className,
      )}
    >
      {children}
    </span>
  );
}

const STATUS_CHIP_CLASS: Record<ReportStatus, string | undefined> = {
  baru: styles.chipStatusBaru,
  terverifikasi: styles.chipStatusTerverifikasi,
  ditangani: styles.chipStatusDitangani,
  selesai: styles.chipStatusSelesai,
  disembunyikan: styles.chipStatusDisembunyikan,
};

export function StatusChip({ status, className }: { status: ReportStatus; className?: string }) {
  return (
    <span className={cx(styles.chip, STATUS_CHIP_CLASS[status], className)}>
      {STATUS_SHORT_LABELS[status]}
    </span>
  );
}

export function CategoryChip({ label, className }: { label: string; className?: string }) {
  return <span className={cx(styles.chip, className)}>{label}</span>;
}

export function SeedBadge({ label = 'Contoh', className }: { label?: string; className?: string }) {
  return <span className={cx(styles.seedBadge, className)}>{label}</span>;
}

export function InputWell({
  label,
  hint,
  id,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  id: string;
}) {
  return (
    <div className={styles.fieldGroup}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <input id={id} className={cx(styles.inputWell, className)} {...props} />
      {hint ? <span className={styles.fieldHint}>{hint}</span> : null}
    </div>
  );
}

export function TextareaWell({
  label,
  hint,
  id,
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  hint?: string;
  id: string;
}) {
  return (
    <div className={styles.fieldGroup}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <textarea
        id={id}
        className={cx(styles.inputWell, styles.textareaWell, className)}
        {...props}
      />
      {hint ? <span className={styles.fieldHint}>{hint}</span> : null}
    </div>
  );
}

export function SelectWell({
  label,
  hint,
  id,
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  hint?: string;
  id: string;
}) {
  return (
    <div className={styles.fieldGroup}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <select id={id} className={cx(styles.inputWell, styles.selectWell, className)} {...props}>
        {children}
      </select>
      {hint ? <span className={styles.fieldHint}>{hint}</span> : null}
    </div>
  );
}

export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className={styles.tooltipAnchor}>
      {children}
      <span role="tooltip" className={styles.tooltipBubble}>
        {text}
      </span>
    </span>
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
  title = 'Terjadi kendala saat memuat data',
  description,
  action,
}: {
  title?: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <section className={styles.stateBox} role="alert" aria-label={title}>
      <h3 className={cx(styles.stateTitle, styles.errorTone)}>{title}</h3>
      <p className={styles.stateBody}>{description}</p>
      {action}
    </section>
  );
}
