import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Brand } from '@/components/brand';
import { HeroCore } from '@/components/hero-core';
import { LandingForm } from '@/components/landing-form';
import { LandingExample } from '@/components/landing-example';
import { LandingFooter } from '@/components/landing-footer';
import './landing.css';

export default function Home() {
  return (
    <div className="landing">
      <header className="site-header landing-header">
        <div className="site-shell header-inner">
          <Brand />
          <nav aria-label="Навигация по лендингу" className="landing-nav">
            <a href="#how">Как работает</a>
            <a href="#example">Пример отчёта</a>
          </nav>
          <div className="header-account">
            <Link href="/auth" className="login-link">Войти</Link>
            <Link href="/diagnostic" className="button button-outline header-action">К диагностике <ArrowUpRight size={17} aria-hidden="true" /></Link>
          </div>
        </div>
      </header>
      <main id="main">
        <section className="hero site-shell">
          <div className="hero-copy">
            <p className="landing-eyebrow"><span aria-hidden="true" /> Диагностика бизнес-процессов</p>
            <h1>Сначала докажи.<br /><em>Потом внедряй.</em></h1>
            <p className="hero-description">Сравните затраты на ручную работу, автоматизацию и ИИ. Узнайте, что окупится, и получите план пилота.</p>
            <LandingForm />
          </div>
          <HeroCore />
        </section>

        <div className="site-shell hero-divider">
          <a href="#example">От исходных данных к решению <ArrowDownRight size={18} aria-hidden="true" /></a>
          <span>Для диагностики не нужен аккаунт</span>
        </div>
        <LandingExample />
      </main>
      <LandingFooter />
    </div>
  );
}
