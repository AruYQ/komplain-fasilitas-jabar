import Link from 'next/link';
import { BrandLogo } from '@/components/nav/BrandLogo';

export default function NotFoundPage() {
  return (
    <section
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: '0.85rem',
        padding: '3.25rem 1.25rem',
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--surface)',
      }}
    >
      <BrandLogo size={42} />
      <span
        className="mono"
        style={{
          fontSize: '0.78rem',
          fontWeight: 700,
          color: 'var(--brand)',
          backgroundColor: 'var(--brand-soft)',
          padding: '0.2rem 0.65rem',
          borderRadius: '999px',
        }}
      >
        404
      </span>
      <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: 'var(--text)' }}>
        Halaman Tidak Ditemukan
      </h1>
      <p
        style={{
          margin: 0,
          maxWidth: '42ch',
          fontSize: '0.88rem',
          lineHeight: 1.55,
          color: 'var(--secondary)',
        }}
      >
        Laporan atau wilayah Jawa Barat yang Anda cari mungkin telah dihapus, disembunyikan oleh
        moderator, atau tautannya keliru.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', marginTop: '0.35rem' }}>
        <Link
          href="/"
          style={{
            height: '38px',
            padding: '0 1.05rem',
            borderRadius: '999px',
            backgroundColor: 'var(--brand)',
            color: 'var(--on-brand)',
            fontSize: '0.84rem',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          Kembali ke Beranda
        </Link>
        <Link
          href="/peta"
          style={{
            height: '38px',
            padding: '0 1.05rem',
            borderRadius: '999px',
            border: '1px solid var(--border)',
            backgroundColor: 'var(--surface-subtle)',
            color: 'var(--text)',
            fontSize: '0.84rem',
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          Lihat Peta Jabar
        </Link>
      </div>
    </section>
  );
}
