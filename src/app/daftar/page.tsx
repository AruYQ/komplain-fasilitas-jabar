import type { Metadata } from 'next';
import { AuthPageView } from '@/features/auth/AuthPageView';

export const metadata: Metadata = {
  title: 'Daftar Akun Warga — Komplain Jabar',
  description:
    'Daftar akun warga Komplain Jabar dengan verifikasi OTP 6 digit atau akun Google untuk melaporkan kondisi fasilitas publik di 27 kab/kota Jawa Barat.',
};

export default function DaftarPage() {
  return <AuthPageView initialMode="register" />;
}
