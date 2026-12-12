'use client';

import { useState } from 'react';
import { ArrowDown, ArrowRight, BarChart3, CircleCheck, RotateCcw, ShieldCheck, SlidersHorizontal, Wallet } from 'lucide-react';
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
const colors = { baseline: '#96968c', automation: '#314b3d', ai: '#9eae61' };
const strategyOrder: Strategy[] = ['baseline', 'automation', 'ai'];
const compact = new Intl.NumberFormat('ru-RU', { notation: 'compact' });

function MoneyChart({ data }: { data: { strategy: Strategy; name: string; year: number }[] }) {
  return (
    <div className="report-chart" role="img" aria-label={data.map(item => `${strategyTitles[item.strategy]} ${rubles.format(item.year)}`).join(', ')}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 320, height: 224 }}>
        <BarChart data={data} margin={{ top: 10, right: 12, bottom: 1, left: 0 }}>
          <CartesianGrid vertical={false} stroke="#e5eee9" strokeDasharray="4 5" />
          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#506359' }} />
          <YAxis width={67} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#506359' }}
            tickFormatter={value => typeof value === 'number' ? compact.format(value) : String(value)} />
          <Tooltip formatter={value => typeof value === 'number' ? [rubles.format(value), 'Эффект за год'] : '—'}
            cursor={{ fill: '#f0f7f4' }} />
          <ReferenceLine y={0} stroke="#90a69a" />
          <Bar dataKey="year" name="Эффект за год" maxBarSize={62} isAnimationActive={false} radius={4}>
            {data.map(item => <Cell key={item.strategy} fill={item.year < 0 ? '#b6534c' : colors[item.strategy]} />)}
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
  const { result } = report;
  const assumption = settings[strategy];
  const variants = [...result.variants].sort((a, b) => strategyOrder.indexOf(a.strategy) - strategyOrder.indexOf(b.strategy));
  const chartData = variants.map(variant => ({ strategy: variant.strategy, name: chartLabels[variant.strategy], year: variant[scenario].netYear }));
  const isInSync = !pending && !error;

  return (
    <>
      {demo && <InlineNotice><strong>Демо-кейс.</strong> Сценарий начат с демонстрационных данных. Прогноз рассчитывает AI Vector Core.</InlineNotice>}
      <div className="metric-grid">
        <article className="panel metric">
          <div className="metric-label"><Wallet size={19} aria-hidden="true" /> Текущие трудозатраты</div>
          <strong>{rubles.format(result.currentMonthlyLabor)}</strong><span>в месяц</span>
        </article>
        <article className="panel metric">
          <div className="metric-label"><ShieldCheck size={19} aria-hidden="true" /> Готовность к внедрению</div>
          <strong>{integer.format(result.readinessScore)} <small>/ 100</small></strong>
          <span>Известный вес критериев: {integer.format(result.readinessKnownWeight)} из 100</span>
          {result.readinessMissing.length > 0 && <p>Неизвестно: {result.readinessMissing.map(getDiagnosticFieldLabel).join(', ')}</p>}
          {result.blockers.length > 0 && <ul>{result.blockers.map((item, index) => <li key={index}>{item}</li>)}</ul>}
        </article>
        <article className="panel metric recommendation" aria-live="polite">
          <div className="metric-label"><CircleCheck size={19} aria-hidden="true" /> Рекомендация</div>
          <strong>{recommendationTitles[result.recommendation]}</strong>
          <ul>{result.reasons.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </article>
      </div>
      <a className="simulator-jump" href="#sim-title">К настройкам симулятора <ArrowDown size={16} aria-hidden="true" /></a>
      <div className="report-grid">
        <section className="panel comparison-panel" aria-labelledby="comparison-title">
          <div className="panel-head"><div className="panel-icon"><BarChart3 size={20} aria-hidden="true" /></div>
            <div><h2 id="comparison-title">Сравнение стратегий</h2><p>Прогноз чистого эффекта за первый год</p></div>
          </div>
          <div className="panel-body">
            <div className="segmented" role="group" aria-label="Сценарий прогноза">
              {scenarios.map(item => <button key={item.key} type="button" aria-pressed={item.key === scenario} onClick={() => setScenario(item.key)}>{item.title}</button>)}
            </div>
            <MoneyChart data={chartData} />
            <div className="comparison-list">
              {variants.map(variant => {
                const value = variant[scenario];
                return <article className="variant" key={variant.strategy}>
                  <h3><span style={{ backgroundColor: colors[variant.strategy] }} />{strategyTitles[variant.strategy]}</h3>
                  <dl>
                    <div><dt>Эффект за год</dt><dd className={value.netYear < 0 ? 'negative' : ''}>{rubles.format(value.netYear)}</dd></div>
                    <div><dt>Эффект в месяц</dt><dd className={value.netMonthly < 0 ? 'negative' : ''}>{rubles.format(value.netMonthly)}</dd></div>
                    <div><dt>ROI</dt><dd>{value.roi === null ? '—' : `${decimal.format(value.roi)}%`}</dd></div>
                    <div><dt>Окупаемость</dt><dd>{variant.strategy === 'baseline' ? '—' : value.paybackMonths === null ? 'Не окупается' : `${decimal.format(value.paybackMonths)} мес.`}</dd></div>
                  </dl>
                  {variant.reasons.length > 0 && <p className="muted">{variant.reasons.join(' ')}</p>}
                </article>;
              })}
            </div>
            <p className="chart-footnote">Версия правил {result.rulesVersion}. Экономический эффект зависит от подтверждения допущений на пилоте.</p>
          </div>
        </section>

        <section className="panel simulator-panel" aria-labelledby="sim-title">
          <div className="panel-head"><div className="panel-icon"><SlidersHorizontal size={20} aria-hidden="true" /></div>
            <div><h2 id="sim-title" tabIndex={-1}>Симулятор</h2><p>Проверьте влияние исходных допущений</p></div>
          </div>
          <div className="panel-body simulator-body">
            <RangeField label="Операций в месяц" display={integer.format(settings.monthlyVolume)} value={settings.monthlyVolume}
              max={Math.min(volumeLimit, Math.max(2000, original.monthlyVolume * 2))} update={monthlyVolume => update({ ...settings, monthlyVolume })} />
            {demo && <div className="segmented" role="group" aria-label="Демонстрационный объём">
              {demoVolumes.map(volume => <button type="button" key={volume} aria-pressed={volume === settings.monthlyVolume}
                onClick={() => update({ ...settings, monthlyVolume: volume })}>{integer.format(volume)}</button>)}
            </div>}
            <div className="segmented" role="group" aria-label="Вариант для настройки">
              <button type="button" aria-pressed={strategy === 'automation'} onClick={() => setStrategy('automation')}>Автоматизация</button>
              <button type="button" aria-pressed={strategy === 'ai'} onClick={() => setStrategy('ai')}>ИИ</button>
            </div>
            <RangeField label="Цена внедрения" display={rubles.format(assumption.setupCost)} value={assumption.setupCost}
              max={Math.min(moneyLimit, Math.max(500000, original.budget * 2, original[strategy].setupCost))} step="any"
              update={setupCost => update({ ...settings, [strategy]: { ...assumption, setupCost } })} />
            <RangeField label="Сокращение времени" display={`${decimal.format(assumption.timeReduction * 100)}%`} value={assumption.timeReduction * 100} max={100}
              update={percent => update({ ...settings, [strategy]: { ...assumption, timeReduction: percent / 100 } })} />
            <RangeField label="Реализация экономии" display={`${decimal.format(settings.realizationFactor * 100)}%`} value={settings.realizationFactor * 100} max={100}
              update={percent => update({ ...settings, realizationFactor: percent / 100 })} />
            <button type="button" className="button button-outline" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> Сбросить параметры</button>
            {pending && <p role="status" className="muted">Обновляем прогноз…</p>}
            {error && <><InlineNotice error>{error} Отображён последний успешный отчёт.</InlineNotice>
              <button type="button" className="text-button" onClick={retry}>Повторить расчёт</button></>}
          </div>
        </section>
      </div>
      <div className="report-actions">
        <button type="button" disabled={!isInSync} className="button button-primary" onClick={openPassport}>
          {result.recommendation === 'baseline' || result.recommendation === 'prepare' ? 'Следующие шаги' : 'Сформировать паспорт проекта'} <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
