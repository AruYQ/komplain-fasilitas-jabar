import type { Metadata } from 'next';
import { AuthPageView } from '@/features/auth/AuthPageView';

export const metadata: Metadata = {
  title: 'Lupa Kata Sandi — Komplain Jabar',
  description:
    'Atur ulang kata sandi akun Komplain Jabar dengan kode reset 6 digit yang dikirim ke email Anda.',
};

export default function LupaPasswordPage() {
  return <AuthPageView initialMode="forgot" />;
}
