'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, CircleCheck, LogOut, MoveHorizontal } from 'lucide-react';
import Link from 'next/link';
import { productName } from '@/lib/brand';
import { Brand } from './brand';
import { TilesSphere } from './tiles-sphere';

const profileKey = 'ai-vector:demo-profile';

export function SignIn() {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<string | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { setProfile(sessionStorage.getItem(profileKey)?.slice(0, 60) || null); } catch { /* Storage is optional. */ }
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim().slice(0, 60) || 'Участник демо';
    setProfile(name);
    try { sessionStorage.setItem(profileKey, name); } catch { /* Use the profile on this page. */ }
  }

  function exit() {
    setProfile(null);
    try { sessionStorage.removeItem(profileKey); } catch { /* The in-memory profile is cleared. */ }
  }

  return (
    <div className="auth-page">
      <header className="auth-header site-shell">
        <Brand /><Link className="auth-back" href="/"><ArrowLeft size={16} aria-hidden="true" /> На главную</Link>
      </header>
      <main className="auth-main site-shell" id="main">
        <section className="auth-art" aria-label="Интерактивная сфера">
          <TilesSphere />
          <p>Сначала докажи.<br />Потом внедряй.</p>
          <span className="auth-art-hint" aria-hidden="true"><MoveHorizontal size={17} /> Потяните, чтобы повернуть</span>
        </section>
        <section className="auth-card" aria-labelledby="auth-title">
          {profile ?
            <>
              <h1 id="auth-title">Демо-профиль</h1>
              <p className="auth-explainer"><CircleCheck size={18} aria-hidden="true" /> {profile}</p>
              <Link className="button button-primary button-interactive auth-action" href="/diagnostic">
                <span>Перейти к диагностике</span><span className="button-motion" aria-hidden="true"><ArrowUpRight size={18} /></span>
              </Link>
              <button type="button" className="auth-guest" onClick={exit}><LogOut size={15} aria-hidden="true" /> Выйти</button>
            </> :
            <>
              <h1 id="auth-title">Вход в «{productName}»</h1>
              <p className="auth-explainer">Демо-профиль доступен в этой вкладке.</p>
              <form className="auth-form" onSubmit={enter}>
                <label className="field" htmlFor="demo-name">Имя для профиля <span className="auth-optional">(по желанию)</span></label>
                <input name="name" id="demo-name" maxLength={60} placeholder="Например, Иван" autoComplete="nickname" />
                <button type="submit" className="button button-primary button-interactive auth-action" disabled={!ready}>
                  <span>Войти в демо</span><span className="button-motion" aria-hidden="true"><ArrowUpRight size={18} /></span>
                </button>
              </form>
              <div className="auth-demo-entry">
                <p>Демо без регистрации</p>
                <Link className="button button-outline" href="/diagnostic?demo=1">Открыть демопроект</Link>
              </div>
            </>}
          <Link className="auth-cabinet" href="/entrepreneur">Кабинет предпринимателя <ArrowUpRight size={18} aria-hidden="true" /></Link>
          <Link className="auth-cabinet" href="/developer">Кабинет разработчика <ArrowUpRight size={18} aria-hidden="true" /></Link>
        </section>
      </main>
    </div>
  );
}
