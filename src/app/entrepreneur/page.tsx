import type { Metadata } from 'next';
import { EntrepreneurCabinet } from '@/components/entrepreneur-cabinet';
import '../auth/auth.css';
import './entrepreneur.css';

export const metadata: Metadata = { title: 'Кабинет предпринимателя', robots: { index: false } };

export default async function EntrepreneurPage({ searchParams }: {
  searchParams: Promise<{ from?: string; register?: string; save?: string }>;
}) {
  const query = await searchParams;
  return <EntrepreneurCabinet returnToChat={query.from === 'chat' && query.save === undefined}
    startRegistration={query.register === '1'} />;
}
