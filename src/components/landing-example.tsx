'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { DEMO_INPUT, type AnalysisResult } from '@/shared/contracts';
import { errorMessage, requestAnalysis } from '@/lib/client/api';
import { demoVolumes, integer, recommendationTitles, rubles, strategyTitles } from '@/lib/client/diagnostic';

type ExampleResponse = {
  volume: number;
  attempt: number;
  result: AnalysisResult | null;
  error?: string;
};

const choices = ['baseline', 'automation', 'ai'] as const;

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
    }, { rootMargin: '180px 0px' });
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

  const variants = choices.flatMap(strategy => result?.variants.filter(variant => variant.strategy === strategy) ?? []);

  return (
    <section className="landing-example" id="example" ref={section}>
      <div className="site-shell">
        <div className="example-perspective">
          <div className="example-board">
            <div className="example-intro">
              <p>Демонстрационный кейс</p>
              <h2>Как быстрее обрабатывать заявки?</h2>
              <p>Менеджеры разбирают входящие заявки вручную. Измените объём и сравните три подхода.</p>
              <Link className="example-link" href={`/diagnostic?demo=1&volume=${volume}`}>Открыть демо-кейс <ArrowUpRight size={17} aria-hidden="true" /></Link>
            </div>
            <div className="example-board-content">
              <div className="example-board-head">
                <div className="example-volume" role="group" aria-label="Заявок в месяц">
                  <span aria-hidden="true">Заявок в месяц</span>
                  {demoVolumes.map(item => (
                    <button type="button" key={item} aria-pressed={item === volume} onClick={() => { setVolume(item); setVisible(true); }}>
                      {integer.format(item)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="example-comparison" aria-busy={!current}>
                <p className="example-chart-label">Чистый эффект за первый год</p>
                {current?.error && <div className="example-error" role="alert">
                  <p>{current.error}</p>
                  <button type="button" className="text-button" onClick={() => setAttempt(value => value + 1)}>Повторить расчёт</button>
                </div>}
                {variants.map(variant => {
                  const value = variant.base.netYear;
                  return (
                    <div className="example-row" key={variant.strategy} data-recommended={variant.strategy === result?.recommendation && variant.strategy !== 'baseline'}>
                      <span>{strategyTitles[variant.strategy]}</span>
                      <strong>{rubles.format(value)}</strong>
                    </div>
                  );
                })}
                {!current && <p className="example-pending" role="status">Считаем демо-сценарий…</p>}
              </div>
              {result && <p className="example-result" aria-live="polite">{recommendationTitles[result.recommendation]}</p>}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
