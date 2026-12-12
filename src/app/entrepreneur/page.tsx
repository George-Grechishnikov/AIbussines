import type { Metadata } from 'next';
import { EntrepreneurCabinet } from '@/components/entrepreneur-cabinet';
import './entrepreneur.css';

export const metadata: Metadata = { title: 'Кабинет предпринимателя', robots: { index: false } };

export default function EntrepreneurPage() {
  return <EntrepreneurCabinet />;
}
