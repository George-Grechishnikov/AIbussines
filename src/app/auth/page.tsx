import type { Metadata } from 'next';
import { SignIn } from '@/components/sign-in';
import './auth.css';

export const metadata: Metadata = { title: 'Вход' };

export default function AuthPage() {
  return <SignIn />;
}
