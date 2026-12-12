'use client';

import { useState } from 'react';
import { ArrowRight, FileText, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AnalysisInput, Strategy } from '@/shared/contracts';
import { getDiagnosticFieldLabel } from '@/shared/diagnostic-fields';
import { decimal, demoVolumes, integer, moneyLimit, recommendationTitles, rubles, strategyTitles, volumeLimit, type Report } from '@/lib/client/diagnostic';
import { InlineNotice } from './process-form';

const scenarios = [
  { key: 'conservative', title: 'Консервативный' },
  { key: 'base', title: 'Базовый' },
  { key: 'optimistic', title: 'Оптимистичный' },
] as const;
type ScenarioKey = typeof scenarios[number]['key'];
const chartLabels: Record<Strategy, string> = { baseline: 'Как есть', automation: 'Авто', ai: 'ИИ' };
const colors = { baseline: 'var(--plot-base)', automation: 'var(--plot-auto)', ai: 'var(--plot-ai)' };
const strategyOrder: Strategy[] = ['baseline', 'automation', 'ai'];
const compact = new Intl.NumberFormat('ru-RU', { notation: 'compact' });

export function MoneyChart({ data }: { data: { strategy: Strategy; name: string; year: number }[] }) {
  return (
    <div className="report-chart" role="img" aria-label={data.map(item => `${strategyTitles[item.strategy]} ${rubles.format(item.year)}`).join(', ')}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 320, height: 224 }}>
        <BarChart data={data} margin={{ top: 10, right: 12, bottom: 1, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="4 5" />
          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--color-muted)' }} />
          <YAxis width={67} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
            tickFormatter={value => typeof value === 'number' ? compact.format(value) : String(value)} />
          <Tooltip formatter={value => typeof value === 'number' ? [rubles.format(value), 'Эффект за год'] : 'Нет данных'}
            cursor={{ fill: 'var(--surface)' }} />
          <ReferenceLine y={0} stroke="var(--line-strong)" />
          <Bar dataKey="year" name="Эффект за год" maxBarSize={62} isAnimationActive={false} radius={4}>
            {data.map(item => <Cell key={item.strategy} fill={item.year < 0 ? 'var(--negative)' : colors[item.strategy]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function RangeField({ label, display, value, min = 0, max, step = 1, update }: {
  label: string; display: string; value: number; min?: number; max: number; step?: number | 'any'; update: (value: number) => void;
}) {
  return <label className="range-field">
    <span><span>{label}</span><output>{display}</output></span>
    <input type="range" aria-label={label} aria-valuetext={display} min={min} max={max} step={step} value={value} onChange={event => update(event.currentTarget.valueAsNumber)} />
  </label>;
}

export function AnalysisReport({ report, settings, original, demo, pending, error, update, reset, retry, openPassport }: {
  report: Report;
  settings: AnalysisInput;
  original: AnalysisInput;
  demo: boolean;
  pending: boolean;
  error: string | null;
  update: (settings: AnalysisInput) => void;
  reset: () => void;
  retry: () => void;
  openPassport: () => void;
}) {
  const [scenario, setScenario] = useState<ScenarioKey>('base');
  const [strategy, setStrategy] = useState<'automation' | 'ai'>('automation');
  const hours = report.input.monthlyVolume * report.input.minutesPerItem / 60;
  const { result } = report;
  const assumption = settings[strategy];
  const variants = [...result.variants].sort((a, b) => strategyOrder.indexOf(a.strategy) - strategyOrder.indexOf(b.strategy));
  const chartData = variants.map(variant => ({ strategy: variant.strategy, name: chartLabels[variant.strategy], year: variant[scenario].netYear }));
  const recommendsAction = result.recommendation === 'automation' || result.recommendation === 'ai';

  return (
    <>
      <div className="comparison-tools">
        <div className="segmented" role="group" aria-label="Сценарий прогноза">
          {scenarios.map(item => <button key={item.key} type="button" aria-pressed={item.key === scenario} onClick={() => setScenario(item.key)}>{item.title}</button>)}
        </div>
        <span>{demo ? 'Прогноз на демоданных' : 'Чистый эффект за первый год'}</span>
      </div>
      <div className="strategy-grid" aria-busy={pending}>
        {variants.map(variant => {
          const value = variant[scenario];
          const isRecommended = variant.strategy === result.recommendation && variant.strategy !== 'baseline';
          return (
            <article key={variant.strategy} className="strategy-card" data-strategy={variant.strategy} data-recommended={isRecommended}>
              <h2>{strategyTitles[variant.strategy]}</h2>
              <p className={value.netYear < 0 ? 'negative strategy-value' : 'strategy-value'} key={value.netYear}>
                {rubles.format(value.netYear)} <small>за год</small>
              </p>
              <p className="strategy-period">{variant.strategy === 'baseline' ? 'Показатель для сравнения' : `Эффект в месяц: ${rubles.format(value.netMonthly)}`}</p>
              {isRecommended && <span className="strategy-leader">Рекомендация по базовому сценарию</span>}
            </article>
          );
        })}
      </div>

      <div className="forecast-plots" aria-busy={pending}>
        <section className="panel panel-body">
          <h2>Чистый эффект за год, ₽</h2>
          <MoneyChart data={chartData} />
        </section>
        <section className="panel panel-body">
          <h2>Трудозатраты в месяц</h2>
          <p>{report.input.process} · {integer.format(report.input.monthlyVolume)} операций по {decimal.format(report.input.minutesPerItem)} мин</p>
          {variants.map(v => {
            const ratio = 1 - v[scenario].reduction;
            return <div key={v.strategy} className="hours-row">
              <div>{strategyTitles[v.strategy]}<strong>{decimal.format(hours * ratio)} ч</strong></div>
              <div aria-hidden="true"><i style={{width: hours ? (ratio * 100) + '%' : '0%', background: colors[v.strategy]}} /></div>
            </div>;
          })}
        </section>
      </div>
      <div className="report-grid">
        <section className="panel simulator-panel" aria-labelledby="sim-title">
          <div className="panel-head"><div className="panel-title"><SlidersHorizontal size={19} aria-hidden="true" /><h2 id="sim-title">Как меняется прогноз</h2></div></div>
          <div className="panel-body simulator-body">
            <RangeField label="Операций в месяц" display={integer.format(settings.monthlyVolume)} value={settings.monthlyVolume}
              max={Math.min(volumeLimit, Math.max(2000, original.monthlyVolume * 2))} update={monthlyVolume => update({ ...settings, monthlyVolume })} />
            {demo && <div className="segmented" role="group" aria-label="Демонстрационный объём">
              {demoVolumes.map(volume => <button type="button" key={volume} aria-pressed={volume === settings.monthlyVolume}
                onClick={() => update({ ...settings, monthlyVolume: volume })}>{integer.format(volume)}</button>)}
            </div>}
            <RangeField label="Реализация экономии" display={`${decimal.format(settings.realizationFactor * 100)}%`} value={settings.realizationFactor * 100} max={100}
              update={percent => update({ ...settings, realizationFactor: percent / 100 })} />
            <details className="assumptions">
              <summary>Стоимость и сокращение времени</summary>
              <div className="assumptions-body">
                <div className="segmented" role="group" aria-label="Вариант для настройки">
                  <button type="button" aria-pressed={strategy === 'automation'} onClick={() => setStrategy('automation')}>Автоматизация</button>
                  <button type="button" aria-pressed={strategy === 'ai'} onClick={() => setStrategy('ai')}>ИИ</button>
                </div>
                <RangeField label="Цена внедрения" display={rubles.format(assumption.setupCost)} value={assumption.setupCost}
                  max={Math.min(moneyLimit, Math.max(500000, original.budget * 2, original[strategy].setupCost))} step="any"
                  update={setupCost => update({ ...settings, [strategy]: { ...assumption, setupCost } })} />
                <RangeField label="Сокращение времени" display={`${decimal.format(assumption.timeReduction * 100)}%`} value={assumption.timeReduction * 100} max={100}
                  update={percent => update({ ...settings, [strategy]: { ...assumption, timeReduction: percent / 100 } })} />
              </div>
            </details>
            <button type="button" className="text-button simulator-reset" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> Сбросить параметры</button>
            {pending && <p role="status" className="muted">Обновляем прогноз…</p>}
            {error && <><InlineNotice error>{error} Отображён последний успешный отчёт.</InlineNotice>
              <button type="button" className="text-button" onClick={retry}>Повторить расчёт</button></>}
          </div>
        </section>

        <section className="panel report-decision" aria-labelledby="decision-title">
          <div className="panel-head"><div className="panel-title"><FileText size={19} aria-hidden="true" /><h2 id="decision-title">{recommendsAction ? 'Паспорт проекта' : 'Следующие шаги'}</h2></div></div>
          <div className="panel-body">
            <div className="decision-summary" aria-live="polite">
              {scenario !== 'base' && <p className="muted">Рекомендация и паспорт рассчитаны по базовому сценарию.</p>}
              <strong>{recommendationTitles[result.recommendation]}</strong>
              <ul>{result.reasons.map((item, index) => <li key={index}>{item}</li>)}</ul>
            </div>
            <button type="button" disabled={pending || !!error} className="button button-primary" onClick={openPassport}>
              {recommendsAction ? 'Сформировать паспорт проекта' : 'Паспорт и следующие шаги'} <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>

      <details className="panel report-details">
        <summary>Готовность и окупаемость</summary>
        <div className="panel-body">
          <p>Текущие трудозатраты: <strong>{rubles.format(result.currentMonthlyLabor)} в месяц</strong></p>
          <p>Готовность: <strong>{integer.format(result.readinessScore)} из 100</strong>. Известный вес критериев: {integer.format(result.readinessKnownWeight)} из 100.</p>
          {result.readinessMissing.length > 0 && <p>Неизвестно: {result.readinessMissing.map(getDiagnosticFieldLabel).join(', ')}</p>}
          {result.blockers.length > 0 && <ul className="report-blockers">{result.blockers.map((item, index) => <li key={index}>{item}</li>)}</ul>}

          <div className="comparison-list">
            {variants.map(variant => {
              const value = variant[scenario];
              return <article className="variant" key={variant.strategy}>
                <h3>{strategyTitles[variant.strategy]}</h3>
                <dl>
                  <div><dt>ROI</dt><dd>{value.roi === null ? 'Нет данных' : `${decimal.format(value.roi)}%`}</dd></div>
                  <div><dt>Окупаемость</dt><dd>{variant.strategy === 'baseline' ? 'Не применяется' : value.paybackMonths === null ? 'Не окупается' : `${decimal.format(value.paybackMonths)} мес.`}</dd></div>
                </dl>
                {variant.reasons.length > 0 && <p className="muted">{variant.reasons.join(' ')}</p>}
              </article>;
            })}
          </div>
          <p className="chart-footnote">Версия правил {result.rulesVersion}. Экономический эффект зависит от подтверждения допущений на пилоте.</p>
        </div>
      </details>
    </>
  );
}
