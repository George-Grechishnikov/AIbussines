import Link from 'next/link';
import { ArrowUp, ArrowUpRight } from 'lucide-react';
import { Brand } from './brand';

export function LandingFooter() {
  return (
    <footer className="rosa-end">
      <div className="rosa-wrap">
        <Link className="rosa-final" href="/chat">
          <span>Начать<br />диагностику</span><ArrowUpRight strokeWidth={1.2} aria-hidden="true" />
        </Link>
        <div className="rosa-colophon">
          <Brand />
          <nav aria-label="Навигация в подвале">
            <a href="#how">Как работает</a>
            <Link href="/diagnostic?demo=1">Открыть демо</Link>
            <Link href="/developer">Разработчикам</Link>
            <Link href="/auth">Войти</Link>
          </nav>
          <a href="#top" aria-label="Наверх"><ArrowUp size={26} strokeWidth={1.5} aria-hidden="true" /></a>
        </div>
      </div>
    </footer>
  );
}
