import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Diagnostic } from '@/components/diagnostic';

export const metadata: Metadata = { title: 'Диагностика процесса' };

export default async function DiagnosticPage({ searchParams }: {
  searchParams: Promise<{ demo?: string }>;
}) {
  if ((await searchParams).demo !== undefined) redirect('/chat');
  return <Diagnostic />;
}
