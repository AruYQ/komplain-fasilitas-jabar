import type { Metadata } from 'next';
import { TermsPageView } from '@/features/legal/LegalPagesView';

export const metadata: Metadata = {
  title: 'Syarat & Ketentuan — Komplain Jabar',
  description:
    'Syarat & Ketentuan layanan Komplain Jabar: ruang lingkup 27 kabupaten/kota Jawa Barat, aturan konten jujur, larangan doxxing, disclaimer status Selesai, dan hak cipta.',
};

export default function SyaratPage() {
  return <TermsPageView />;
}
