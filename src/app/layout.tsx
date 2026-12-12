import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Vector — Backend",
  description: "Серверное API диагностики бизнес-процессов",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ru"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
