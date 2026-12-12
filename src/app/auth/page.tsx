import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SignIn } from '@/components/sign-in';
import './auth.css';

export const metadata: Metadata = { title: 'Вход' };

export default async function AuthPage({ searchParams }: {
  searchParams: Promise<{ save?: string | string[] }>;
}) {
  if ((await searchParams).save !== undefined) redirect('/entrepreneur?save=1');
  return <SignIn />;
}
