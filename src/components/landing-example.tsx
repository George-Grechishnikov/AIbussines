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
  const amounts = variants.map(variant => variant.base.netYear);
  const min = Math.min(0, ...amounts);
  const max = Math.max(0, ...amounts);
  const range = max - min || 1;

  return (
    <section className="landing-example" id="example" ref={section}>
      <div className="site-shell">
        <div className="example-heading">
          <div><p className="landing-eyebrow"><span aria-hidden="true" /> Демо-расчёт</p><h2>Одна задача.<br />Три варианта.</h2></div>
          <div className="example-intro"><p>Компания обрабатывает заявки вручную. Посмотрите, когда обычная автоматизация выгоднее ИИ и при каком объёме стоит пересмотреть решение.</p>
            <Link className="example-link" href={`/diagnostic?demo=1&volume=${volume}`}>Открыть демо-кейс <ArrowUpRight size={19} aria-hidden="true" /></Link>
          </div>
        </div>
        <div className="example-perspective">
          <div className="example-board">
            <div className="example-board-head">
              <strong>Обработка входящих заявок</strong>
              <div className="example-volume" role="group" aria-label="Заявок в месяц">
                <span aria-hidden="true">Заявок в месяц</span>
                {demoVolumes.map(item => (
                  <button type="button" key={item} aria-pressed={item === volume} onClick={() => { setVolume(item); setVisible(true); }}>
                    {integer.format(item)}
                  </button>
                ))}
              </div>
            </div>
            <div className="example-board-content">
              <div className="example-comparison" aria-busy={!current}>
                <p className="example-chart-label">Чистый эффект за первый год</p>
                {current?.error && <div className="example-error" role="alert">
                  <p>{current.error}</p>
                  <button type="button" className="text-button" onClick={() => setAttempt(value => value + 1)}>Повторить расчёт</button>
                </div>}
                {variants.map(variant => {
                  const value = variant.base.netYear;
                  return (
                    <div className="example-row" key={variant.strategy}>
                      <div><span>{strategyTitles[variant.strategy]}</span><strong>{rubles.format(value)}</strong></div>
                      <div className="example-bar" aria-hidden="true"
                        data-sign={value < 0 ? 'negative' : 'positive'} data-strategy={variant.strategy}>
                        <span className="example-zero" style={{ left: `${-min * 100 / range}%` }} />
                        <i style={{ left: `${(Math.min(0, value) - min) * 100 / range}%`, width: `${Math.abs(value) * 100 / range}%` }} />
                      </div>
                    </div>
                  );
                })}
                {!current && <p className="example-pending" role="status">Считаем демо-сценарий…</p>}
              </div>
              <aside className="example-result" aria-live="polite">
                <span>Рекомендация</span>
                {result ? <><strong>{recommendationTitles[result.recommendation]}</strong><p>{result.reasons[0]}</p></> :
                  <p>{current?.error ? 'Отчёт появится после успешного расчёта.' : 'Готовим отчёт'}</p>}
              </aside>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
