import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Brand } from './brand';

export function LandingFooter() {
  return (
    <footer className="site-shell vector-footer">
      <Brand />
      <nav className="footer-nav" aria-label="Навигация в подвале">
        <a href="#how">Как работает</a>
        <a href="#example">Разбор кейса</a>
        <a href="#roles">Для участников</a>
      </nav>
      <Link className="footer-demo" href="/diagnostic?demo=1">Открыть демо <ArrowRight size={16} aria-hidden="true" /></Link>
    </footer>
  );
}
