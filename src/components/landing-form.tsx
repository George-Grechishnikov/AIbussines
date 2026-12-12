'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { startDescription } from '@/lib/client/diagnostic';

const example = 'Менеджеры тратят много времени на обработку входящих заявок. Можно ли сократить ручную работу?';

export function LandingForm() {
  const [description, setDescription] = useState('');
  const [navigating, startTransition] = useTransition();
  const router = useRouter();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = description.trim();
    if (!text || navigating) return;
    startDescription(text);
    startTransition(() => router.push('/diagnostic?start=1'));
  }

  return (
    <form className="hero-form" onSubmit={submit}>
      <div className="hero-field">
        <label htmlFor="description">Какой процесс хотите улучшить?</label>
        <textarea id="description" rows={2} value={description}
          onChange={event => {
            event.currentTarget.setCustomValidity('');
            setDescription(event.currentTarget.value);
          }}
          onBlur={event => {
            const field = event.currentTarget;
            field.setCustomValidity(field.value && !field.value.trim() ? 'Опишите процесс, чтобы начать диагностику.' : '');
          }}
          maxLength={300} required placeholder="Например, обработка входящих заявок" />
        <div className="hero-field-meta">
          <button type="button" className="text-button" onClick={() => {
            setDescription(example);
            const field = document.getElementById('description') as HTMLTextAreaElement | null;
            field?.setCustomValidity('');
            field?.focus();
          }}>Подставить пример</button>
          {description.length >= 200 && <span>{description.length}/300</span>}
        </div>
      </div>
      <div className="hero-actions">
        <button className="button button-primary button-interactive" type="submit" disabled={navigating}>
          <span>{navigating ? 'Открываем диагностику…' : 'Начать диагностику'}</span>
          <span className="button-motion" aria-hidden="true"><ArrowUpRight size={18} /></span>
        </button>
        <Link className="hero-demo-link" href="/diagnostic?demo=1">Попробовать демо <ArrowDownRight size={17} aria-hidden="true" /></Link>
      </div>
    </form>
  );
}
