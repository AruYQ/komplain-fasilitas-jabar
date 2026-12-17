import type { Metadata } from 'next';
import { PrivacyPageView } from '@/features/legal/LegalPagesView';

export const metadata: Metadata = {
  title: 'Kebijakan Privasi — Komplain Jabar',
  description:
    'Kebijakan Privasi Komplain Jabar selaras UU PDP No. 27/2022: minimisasi data, penghapusan EXIF/GPS otomatis, keamanan scrypt & HMAC, serta hak akses dan hapus akun.',
};

export default function PrivasiPage() {
  return <PrivacyPageView />;
}
