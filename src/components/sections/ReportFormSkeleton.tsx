'use client';

import { useState } from 'react';
import {
  Button,
  InputWell,
  MorphismCard,
  SeedBadge,
  SelectWell,
  TextareaWell,
  WellBox,
} from '@/components/ui/Primitives';
import { FACILITY_CATEGORIES, WEST_JAVA_REGIONS } from '@/lib/constants';
import { useDummyUser } from '@/lib/dummy-auth';
import { pushToast } from '@/lib/toast-store';
import styles from './ReportFormSkeleton.module.css';

export function ReportFormSkeleton() {
  const user = useDummyUser();
  const [title, setTitle] = useState('');
  const [regionSlug, setRegionSlug] = useState('kota-bandung');
  const [categorySlug, setCategorySlug] = useState('jalan-trotoar');
  const [locationLabel, setLocationLabel] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!title.trim() || !body.trim()) {
      pushToast('Lengkapi judul dan deskripsi keluhan terlebih dahulu.', 'accent');
      return;
    }

    setSubmitting(true);
    window.setTimeout(() => {
      setSubmitting(false);
      pushToast(
        user
          ? `Simulasi Fase 1: laporan contoh oleh ${user.displayName} siap disimpan setelah Fase 2–3.`
          : 'Simulasi Fase 1: form valid. Penyimpanan ke database aktif mulai Fase 2–3.',
      );
      setTitle('');
      setLocationLabel('');
      setBody('');
    }, 350);
  };

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <SeedBadge label="Kerangka Form · Simulasi Fase 1" />
        <h1 className={styles.title}>Buat Laporan Fasilitas</h1>
        <p className={styles.subtitle}>
          Laporkan kondisi fasilitas publik yang rusak atau membahayakan warga di 27 kabupaten/kota
          Jawa Barat.
        </p>
      </header>

      <WellBox className={styles.privacyWell}>
        <h2 className={styles.privacyTitle}>Pengingat Privasi Pelapor</h2>
        <p className={styles.privacyText}>
          Jangan menuliskan alamat persis rumah, nomor telepon, atau data pribadi orang lain. Pada
          pengunggahan foto (Fase 2–3), mohon samarkan wajah warga maupun plat nomor kendaraan;
          metadata lokasi EXIF akan otomatis dihapus di server.
        </p>
      </WellBox>

      <MorphismCard>
        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.sessionBar}>
            <span className={`${styles.sessionTag} mono`}>
              Pelapor: {user ? `${user.displayName} (@${user.username})` : 'Mode Pembaca (dummy)'}
            </span>
          </div>

          <InputWell
            id="report-title"
            label="Judul laporan"
            placeholder="Contoh: Lampu PJU mati di jalur penghubung utama"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={140}
          />

          <div className={styles.rowTwo}>
            <SelectWell
              id="report-region"
              label="Kabupaten / Kota"
              value={regionSlug}
              onChange={(event) => setRegionSlug(event.target.value)}
            >
              {WEST_JAVA_REGIONS.map((region) => (
                <option key={region.slug} value={region.slug}>
                  {region.displayName}
                </option>
              ))}
            </SelectWell>

            <SelectWell
              id="report-category"
              label="Kategori fasilitas"
              value={categorySlug}
              onChange={(event) => setCategorySlug(event.target.value)}
            >
              {FACILITY_CATEGORIES.map((category) => (
                <option key={category.slug} value={category.slug}>
                  {category.name}
                </option>
              ))}
            </SelectWell>
          </div>

          <InputWell
            id="report-location"
            label="Lokasi kasar (opsional)"
            placeholder="Contoh: Kec. Cicendo · dekat simpang arteri"
            hint="Cukup tulis kecamatan atau patokan umum, bukan nomor rumah."
            value={locationLabel}
            onChange={(event) => setLocationLabel(event.target.value)}
            maxLength={120}
          />

          <TextareaWell
            id="report-body"
            label="Deskripsi kondisi fasilitas"
            placeholder="Jelaskan kerusakan yang terlihat, dampaknya bagi warga, dan sudah berapa lama terjadi..."
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={2000}
          />

          <WellBox className={styles.photoStub}>
            <span className={styles.photoTitle}>Unggah foto laporan (aktif di Fase 2–3)</span>
            <span className={styles.photoHint}>
              Akan mendukung kompresi thumbnail dan penghapusan metadata EXIF otomatis di server.
            </span>
          </WellBox>

          <div className={styles.actions}>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Memeriksa...' : 'Uji Kirim Laporan (Simulasi)'}
            </Button>
          </div>
        </form>
      </MorphismCard>
    </div>
  );
}
