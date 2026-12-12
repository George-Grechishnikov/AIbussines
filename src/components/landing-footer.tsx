import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { Brand } from './brand';

export function LandingFooter() {
  return (
    <footer className="vector-footer">
      <div className="site-shell footer-links">
        <div className="footer-intro">
          <p>Готовы оценить свой процесс?</p>
          <Link className="button button-interactive footer-action" href="/diagnostic">
            <span>Начать диагностику</span><span className="button-motion" aria-hidden="true"><ArrowUpRight size={18} /></span>
          </Link>
        </div>
        <nav className="footer-nav" aria-label="Навигация в подвале">
          <a href="#how">Как работает</a>
          <a href="#example">Пример отчёта</a>
          <Link href="/auth">Войти</Link>
          <a href="https://github.com/George-Grechishnikov/AIbussines">GitHub <ArrowUpRight size={14} aria-hidden="true" /></a>
        </nav>
      </div>
      <div className="footer-reveal" aria-hidden="true">
        <div className="footer-type">AI Vector</div>
        <div className="footer-band">Данные <ArrowUpRight /> Расчёт <ArrowUpRight /> Решение</div>
      </div>
      <div className="site-shell footer-base"><Brand /><a href="#main">Наверх <ArrowUpRight size={14} aria-hidden="true" /></a></div>
    </footer>
  );
}
