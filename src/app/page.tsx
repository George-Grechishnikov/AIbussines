import Link from 'next/link';
import { ArrowRight, Menu } from 'lucide-react';
import { Brand } from '@/components/brand';
import { HeroCore } from '@/components/hero-core';
import { LandingExample } from '@/components/landing-example';
import { LandingFooter } from '@/components/landing-footer';
import './landing.css';

const links = [
  { href: '#how', label: 'Как работает' },
  { href: '#example', label: 'Разбор кейса' },
  { href: '#roles', label: 'Для участников' },
];

const steps = [
  { key: 'А', title: 'Диагностика', description: 'Уточните, сколько времени и денег уходит на текущий процесс.' },
  { key: 'Б', title: 'Сравнение', description: 'Сопоставьте ручную работу, обычную автоматизацию и вариант с ИИ.' },
  { key: 'В', title: 'План пилота', description: 'Получите проект требований и критерии проверки результата.' },
];

const roles = [
  { role: 'Заказчик', title: 'Выбирает, что внедрять', description: 'Сравнивает затраты и годовой эффект для своего процесса.' },
  { role: 'Исполнитель', title: 'Планирует пилот', description: 'Получает требования и согласовывает порядок проверки.' },
  { role: 'Проверяющий', title: 'Сверяет результат', description: 'Оценивает итоги по согласованным критериям.' },
];

export default function Home() {
  return (
    <div className="landing">
      <header className="site-header landing-header">
        <div className="site-shell header-inner">
          <Brand />
          <nav aria-label="Навигация по лендингу" className="landing-nav">
            {links.map(({ href, label }) => <a key={href} href={href}>{label}</a>)}
          </nav>
          <Link href="/auth" className="button button-outline site-login">Войти</Link>
          <details className="landing-menu">
            <summary aria-label="Меню"><Menu size={19} aria-hidden="true" /></summary>
            <nav aria-label="Мобильная навигация">
              {links.map(({ href, label }) => <a key={href} href={href}>{label}</a>)}
              <Link href="/auth">Войти</Link>
            </nav>
          </details>
        </div>
      </header>
      <main id="main">
        <section className="site-shell hero">
          <div className="hero-copy">
            <h1>Сначала докажи.<br />Потом внедряй.</h1>
            <p className="hero-description">Сравните три подхода к вашему процессу. Проверьте лучший на своих данных и решите, стоит ли его внедрять.</p>
            <div className="hero-actions">
              <Link className="button button-primary hero-primary" href="/diagnostic?begin=1">Начать диагностику <ArrowRight size={17} aria-hidden="true" /></Link>
              <Link className="button button-outline" href="/diagnostic?demo=1">Открыть демо</Link>
            </div>
          </div>
          <picture className="hero-art">
            <source media="(max-width: 720px)" srcSet="/rassa-hero-mobile.webp" />
            {/* The two crops are original images extracted from the supplied design PDF. */}
            <img src="/rassa-hero.webp" alt="" width={712} height={666} fetchPriority="high" />
          </picture>
        </section>

        <section id="how" className="site-shell method">
          <h2>От вопроса до проверенного решения</h2>
          <ol className="method-steps">
            {steps.map(step => (
              <li key={step.key}>
                <span aria-hidden="true">{step.key}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </li>
            ))}
          </ol>
          <details className="method-details">
            <summary>Как строится расчёт</summary>
            <HeroCore />
          </details>
        </section>

        <LandingExample />

        <section className="site-shell roles" id="roles">
          <h2>Один пилот. Понятные условия.</h2>
          <div className="role-list">
            {roles.map(item => (
              <article key={item.role}>
                <p className="role-label">{item.role}</p>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
          <div className="landing-start">
            <h2>Начните с одного процесса</h2>
            <Link className="button button-primary" href="/diagnostic?begin=1">Начать диагностику <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
