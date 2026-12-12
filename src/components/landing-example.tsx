'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, ChartNoAxesColumnIncreasing } from 'lucide-react';
import { DEMO_INPUT, type AnalysisResult } from '@/shared/contracts';
import { errorMessage, requestAnalysis } from '@/lib/client/api';
import { demoVolumes, integer, recommendationTitles, rubles, strategyTitles } from '@/lib/client/diagnostic';
import './landing-example.css';

type ExampleResponse = {
  volume: number;
  attempt: number;
  result: AnalysisResult | null;
  error?: string;
};

const choices = ['baseline', 'automation', 'ai'] as const;

function Comparison({ result }: { result: AnalysisResult }) {
  const variants = choices.flatMap(strategy => result.variants.filter(item => item.strategy === strategy));
  // The API supplies the signed annual effects. Both sides of zero share a single scale.
  const values = variants.map(item => item.base.netYear);
  const low = Math.min(0, ...values);
  const span = Math.max(0, ...values) - low || 1;
  const zero = -low / span * 100;

  return (
    <dl className="rosa-demo-bars">
      {variants.map(({ strategy, base }) => {
        const value = base.netYear;
        const leader = strategy === result.recommendation;
        return (
          <div className="rosa-demo-row" key={strategy} data-leader={leader}>
            <dt>{strategyTitles[strategy]}</dt>
            <dd>
              <span>{value > 0 && '+'}{rubles.format(value)}</span>
              <div className="rosa-demo-track" aria-hidden="true">
                <i className="rosa-demo-zero" style={{ left: `${zero}%` }} />
                <i className="rosa-demo-fill" style={{
                  left: `${(Math.min(0, value) - low) / span * 100}%`,
                  width: `${Math.abs(value) / span * 100}%`,
                  transformOrigin: value < 0 ? 'right' : 'left',
                }} />
              </div>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function LandingExample() {
  const section = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [volume, setVolume] = useState(DEMO_INPUT.monthlyVolume);
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<ExampleResponse | null>(null);
  const current = response?.volume === volume && response.attempt === attempt ? response : null;
  const result = current?.result;

  useEffect(() => {
    const element = section.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    }, { threshold: 0.12 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    requestAnalysis({ input: { ...DEMO_INPUT, monthlyVolume: volume } }, controller.signal)
      .then(({ result }) => {
        if (!controller.signal.aborted) setResponse({ volume, attempt, result });
      })
      .catch(error => {
        if (!controller.signal.aborted) setResponse({ volume, attempt, result: null, error: errorMessage(error) });
      });
    return () => controller.abort();
  }, [visible, volume, attempt]);

  return (
    <section className="rosa-demo" id="example" ref={section} aria-labelledby="rosa-demo-title">
      <div className="rosa-wrap rosa-demo-layout">
        <div className="rosa-demo-input">
          <p className="rosa-demo-kicker">
            <ChartNoAxesColumnIncreasing aria-hidden="true" size={22} strokeWidth={3} />
            Демо-расчёт
          </p>
          <h2 id="rosa-demo-title">Что выгоднее?</h2>
          <p className="rosa-demo-copy">
            Менеджер тратит {DEMO_INPUT.minutesPerItem} минут на заявку, час его работы стоит {rubles.format(DEMO_INPUT.hourlyCost)}.
            Выберите объём, чтобы сравнить ручную работу, автоматизацию и ИИ.
          </p>
          <div className="rosa-demo-selector" role="group" aria-labelledby="rosa-demo-volume">
            <p id="rosa-demo-volume">Заявок в месяц</p>
            <div className="rosa-demo-options">
              {demoVolumes.map(item => (
                <button type="button" key={item} aria-pressed={item === volume}
                  onClick={() => { setVolume(item); setVisible(true); }}>
                  {integer.format(item)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="rosa-demo-output">
          <h3>Чистый эффект за первый год</h3>
          <div className="rosa-demo-plot" aria-busy={!current}>
            {current?.error && (
              <div className="rosa-demo-error" role="alert">
                <p>{current.error}</p>
                <button type="button" onClick={() => setAttempt(value => value + 1)}>Повторить расчёт</button>
              </div>
            )}
            {result && <Comparison result={result} key={volume} />}
            {!current && <p role="status">Считаем эффект…</p>}
          </div>
          <p className="rosa-demo-result" aria-live="polite" aria-atomic="true">
            {result && <>
              <ArrowRight size={27} aria-hidden="true" />
              <span className="sr-only">Рекомендация при объёме {volume} заявок в месяц. </span>
              {recommendationTitles[result.recommendation]}
            </>}
          </p>
        </div>

        <Link className="rosa-demo-link" href={`/diagnostic?demo=1&volume=${volume}`}>
          Открыть демо-кейс <ArrowUpRight size={22} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
