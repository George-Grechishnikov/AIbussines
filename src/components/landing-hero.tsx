'use client';

import { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Menu, Play, X } from 'lucide-react';
import Link from 'next/link';
import { Brand } from './brand';
import { useScrollSteps } from '@/lib/client/use-scroll-steps';
import { DecisionArt } from './decision-art';

const slides = [
  {
    title: ['Окупится', 'ли ИИ?'],
    body: 'Сравните ручную работу, автоматизацию и ИИ. Рассчитайте, сколько ваш бизнес может сэкономить за год.',
    action: 'Начать диагностику', href: '/diagnostic?begin=1',
  },
  {
    title: ['Что стоит', 'рутина?'],
    body: 'Менеджер тратит десять минут на заявку. Посмотрите, как объём заявок меняет экономику процесса.',
    action: 'Сравнить варианты', href: '#example',
  },
  {
    title: ['С чего', 'начать?'],
    body: 'Укажите цель и бюджет. Если пилот выгоден, Роса составит черновик ТЗ и предложит исполнителей из демо-каталога.',
    action: 'Описать процесс', href: '/diagnostic?begin=1',
  },
];

export function LandingHero() {
  const { track, index, select } = useScrollSteps(slides.length);
  const [open, setOpen] = useState(false);
  const slide = slides[index];

  return (
    <div ref={track} className="rosa-reel" id="top">
    <div className="rosa-fold rosa-wrap">
      <header className="rosa-head" onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          event.currentTarget.querySelector('button')?.focus();
        }
      }}>
        <Brand />
        <nav id="rosa-nav" data-open={open} aria-label="Основная навигация" onClick={() => setOpen(false)}>
          <a href="#how">Как работает</a>
          <a href="#example">Демо-расчёт</a>
          <a href="#questions">Вопросы</a>
        </nav>
        <Link className="rosa-login" href="/auth">Войти <ArrowUpRight size={17} aria-hidden="true" /></Link>
        <button className="rosa-menu" type="button" aria-expanded={open} aria-controls="rosa-nav" aria-label={open ? 'Закрыть меню' : 'Меню'} onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </header>
      <section className="rosa-stage" aria-label="Возможности Росы" aria-roledescription="Карусель">
        <div className="rosa-pitch">
          <div aria-live="polite" aria-atomic="true">
            <div className="rosa-words" key={index}>
              <h1><span>{slide.title[0]}</span>{' '}<span>{slide.title[1]}</span></h1>
              <p>{slide.body}</p>
            </div>
          </div>
          <div className="rosa-actions">
            <Link href={slide.href} className="rosa-primary">{slide.action} <ArrowUpRight size={22} strokeWidth={2} aria-hidden="true" /></Link>
            <Link href="/diagnostic?demo=1" className="rosa-play"><span><Play size={14} fill="currentColor" aria-hidden="true" /></span>Открыть демо</Link>
          </div>
        </div>
        <DecisionArt index={index} />
        <div className="rosa-strip">
          <div className="rosa-switch">
            <button type="button" aria-label="Предыдущий слайд" onClick={() => select((index + slides.length - 1) % slides.length)}>
              <ArrowLeft aria-hidden="true" strokeWidth={1.6} />
            </button>
            <button type="button" aria-label="Следующий слайд" onClick={() => select((index + 1) % slides.length)}>
              <ArrowRight aria-hidden="true" strokeWidth={1.6} />
            </button>
            <span className="rosa-count">0{index + 1}<i><b /></i>0{slides.length}</span>
          </div>
          {index === slides.length - 1
            ? <a className="rosa-down" href="#example" aria-label="К демо-расчёту"><ArrowDown size={22} strokeWidth={1.5} aria-hidden="true" /></a>
            : <button type="button" className="rosa-down" onClick={() => select(index + 1)} aria-label="Листать ниже"><ArrowDown size={22} strokeWidth={1.5} aria-hidden="true" /></button>}
        </div>
      </section>
    </div>
    </div>
  );
}
