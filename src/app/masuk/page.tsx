import type { Metadata } from 'next';
import { AuthPageView } from '@/features/auth/AuthPageView';

export const metadata: Metadata = {
  title: 'Masuk Akun — Komplain Jabar',
  description:
    'Masuk ke Komplain Jabar menggunakan akun website terverifikasi OTP atau akun Google untuk melaporkan dan menguatkan laporan fasilitas publik Jawa Barat.',
};

export default function MasukPage() {
  return <AuthPageView initialMode="login" />;
}
