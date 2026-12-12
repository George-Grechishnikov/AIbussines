import type { Metadata } from 'next';
import { Diagnostic } from '@/components/diagnostic';

export const metadata: Metadata = { title: 'Диагностика процесса' };

export default function DiagnosticPage() {
  return <Diagnostic />;
}
