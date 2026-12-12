import type { Metadata } from 'next';
import '@fontsource-variable/inter-tight';
import { productName } from '@/lib/brand';
import './globals.css';

export const metadata: Metadata = {
  title: { default: `${productName} | Оценка автоматизации бизнеса`, template: `%s | ${productName}` },
  description: 'Сравните экономический эффект автоматизации и ИИ до внедрения.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body><a className="skip-link" href="#main">К основному содержанию</a>{children}</body>
    </html>
  );
}
