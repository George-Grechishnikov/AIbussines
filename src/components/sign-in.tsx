'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, BriefcaseBusiness, CircleCheck, CodeXml, LogOut, Pause, Play, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { demoName, setDemoName } from '@/lib/client/chat-workspace';
import { ClosingTiles } from '@/components/ui/closing-tiles-sphere';
import { Brand } from './brand';

const cabinets = [
  { href: '/entrepreneur', label: 'Кабинет предпринимателя', Icon: BriefcaseBusiness },
  { href: '/developer', label: 'Кабинет разработчика', Icon: CodeXml },
];

export function SignIn() {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<string | null>(null);
  const [scattered, setScattered] = useState(false);
  const [paused, setPaused] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const router = useRouter();

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setProfile(demoName() || null);
      setReady(true);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer.current);
    };
  }, []);

  function scatter(destination?: string) {
    window.clearTimeout(timer.current);
    setScattered(true);
    timer.current = window.setTimeout(() => {
      if (destination) router.push(destination);
      setScattered(false);
    }, destination ? 620 : 1050);
  }

  function navigateTo(event: { preventDefault(): void }, href: string) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    event.preventDefault();
    scatter(href);
  }

  function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim().slice(0, 60) || 'Участник демо';
    setProfile(name);
    setDemoName(name);
    scatter();
  }

  function exit() {
    setProfile(null);
    setDemoName('');
  }

  return (
    <div className="auth-page">
      <ClosingTiles paused={paused} scattered={scattered} onScatter={() => scatter()} />
      <header className="auth-header">
        <Brand />
        <Link className="auth-back" href="/"><ArrowLeft size={16} aria-hidden="true" /> На главную</Link>
      </header>
      <main className="auth-main" id="main">
        <section className="auth-card" data-sphere-safe="" aria-labelledby="auth-title">
          {profile ?
            <>
              <h1 id="auth-title">Демо-профиль</h1>
              <p className="auth-explainer" role="status"><CircleCheck size={18} aria-hidden="true" /> {profile}</p>
              <Link className="auth-action" href="/chat" onNavigate={event => navigateTo(event, '/chat')}>
                Перейти к диагностике <ArrowUpRight size={22} aria-hidden="true" />
              </Link>
              <button type="button" className="auth-guest" onClick={exit}><LogOut size={15} aria-hidden="true" /> Выйти</button>
            </> :
            <>
              <h1 id="auth-title">Вход в Росу</h1>
              <p className="auth-explainer">Демо-профиль доступен в этой вкладке.</p>
              <form className="auth-form" onSubmit={enter}>
                <label className="auth-name">
                  <UserRound size={19} aria-hidden="true" />
                  <span className="sr-only">Имя для профиля (по желанию)</span>
                  <input name="name" id="demo-name" maxLength={60} placeholder="Имя (по желанию)" autoComplete="nickname" />
                </label>
                <button type="submit" className="auth-action" disabled={!ready}>
                  Войти в демо <ArrowUpRight size={22} aria-hidden="true" />
                </button>
              </form>
              <Link className="auth-guest" href="/chat" onNavigate={event => navigateTo(event, '/chat')}>Открыть демочат без регистрации</Link>
            </>}
          <nav className="auth-cabinets" aria-label="Личные кабинеты">
            {cabinets.map(({ href, label, Icon }) => (
              <Link key={href} className="auth-cabinet" href={href} onNavigate={event => navigateTo(event, href)}>
                <Icon size={18} aria-hidden="true" />{label}<ArrowUpRight size={17} aria-hidden="true" />
              </Link>
            ))}
          </nav>
        </section>
      </main>
      <button
        type="button"
        className="auth-pause"
        aria-label={paused ? 'Продолжить вращение' : 'Остановить вращение'}
        onClick={() => setPaused(!paused)}
      >
        {paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
      </button>
    </div>
  );
}
