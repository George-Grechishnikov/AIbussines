import { useMemo, useState } from 'react';
import { setupLimit } from '@/core/break-even';
import { dataQuality } from '@/core/data-quality';
import { decimal, factFields, recommendationTitles, rubles, strategyTitles, volumeLimit, type WizardSession } from '@/lib/client/diagnostic';
import { ForecastFields } from './process-form';
import { MoneyChart } from './analysis-report';

const scenarios = { conservative: 'Осторожный', base: 'Базовый', optimistic: 'Оптимистичный' };

export function ChatMetrics({ session, edit, pending, calculate, simulate }: {
  session: WizardSession;
  edit: (changes: Partial<WizardSession>) => void;
  pending: boolean;
  calculate?: () => void;
  simulate: (monthlyVolume: number | null) => void;
}) {
  const [scenario, setScenario] = useState<keyof typeof scenarios>('base');
  const { draft } = session;
  const report = session.simulation ?? session.report;
  const result = report?.result;
  const selected = result?.variants.find(item => item.strategy === result.recommendation);
  const forecast = selected && selected.strategy !== 'baseline' ? selected[scenario] : undefined;
  const quality = useMemo(() => report && dataQuality(report.input, report.result), [report]);
  const limit = report && selected && selected.strategy !== 'baseline' && setupLimit(report.input, selected.strategy);
  const rows = result?.variants.map(v => ({
    strategy: v.strategy, name: v.strategy === 'ai' ? 'ИИ' : v.strategy === 'baseline' ? 'Как есть' : 'Авто',
    year: v[scenario].netYear,
  }));
  return <section className="metrics" aria-labelledby="metrics-title">
    <div className="metric-title"><h2 id="metrics-title">{result ? 'Сравнение' : 'Показатели'}</h2></div>
    <p>{draft.process || 'Показатели появятся по мере заполнения.'}</p>
    {!result && <dl className="live-facts">
      {factFields.map(({ key, label, unit }) => <div key={key} className="metric-row">
        <dt>{label}</dt><dd>{draft[key] === null ? '—' : `${decimal.format(draft[key])} ${unit}`}</dd>
      </div>)}
    </dl>}
    {result && report && rows && <>
      <div className="verdict" aria-live="polite">
        <small>Рекомендация по базовому сценарию</small>
        <h3>{recommendationTitles[result.recommendation]}</h3>
        {forecast ? <>
          <span>{scenarios[scenario]} прогноз · первый год</span>
          <strong>{rubles.format(forecast.netYear)}</strong>
          <span>{forecast.paybackMonths === null ? 'Не окупается' :
            'Окупаемость · ' + forecast.paybackMonths.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' мес.'}</span>
        </> : <p>{result.reasons[0]}</p>}
      </div>
      <div className="metric-totals">
        <span>Готовность<strong>{result.readinessScore} / 100</strong></span>
        <span>Труд в месяц<strong>{rubles.format(result.currentMonthlyLabor)}</strong></span>
      </div>
      {limit && <p>Предел цены за 12 месяцев работы — {rubles.format(limit.maxSetupPrice)}. С учётом бюджета — {rubles.format(limit.affordable)}.</p>}
      {quality && <details className="stats-simulation">
        <summary>Насколько устойчив расчёт</summary>
        <p>{quality.summary}</p>
        {quality.detail.map(line => <p key={line}>{line}</p>)}
        <p>{quality.sensitivity} {quality.assumptions}</p>
      </details>}
      <h3>Чистый эффект за первый год</h3>
      <div className="scenario-switch">{(Object.keys(scenarios) as (keyof typeof scenarios)[]).map(key =>
        <button key={key} aria-pressed={key === scenario} onClick={() => setScenario(key)}>{scenarios[key]}</button>)}</div>
      <MoneyChart data={rows}/>
      {rows.map(row => <div className="metric-row" key={row.strategy}>
        {strategyTitles[row.strategy]}<strong>{rubles.format(row.year)}</strong>
      </div>)}
      <details className="stats-simulation">
        <summary>Проверить другой объём</summary>
        <form onSubmit={event => {
          event.preventDefault();
          simulate(Number(new FormData(event.currentTarget).get('volume')));
        }}>
          <label>Операций в месяц для прогноза
            <input key={report.input.monthlyVolume} name="volume" type="number" required min={0} max={volumeLimit} step={1}
              defaultValue={report.input.monthlyVolume} disabled={pending} />
          </label>
          <button type="submit" className="button button-outline" disabled={pending}>Пересчитать прогноз</button>
        </form>
        {session.simulation && <button type="button" className="text-button" disabled={pending}
          onClick={() => simulate(null)}>Вернуть исходный объём</button>}
      </details>
      <a className="button button-primary" href="/entrepreneur?save=1">{session.simulation ? 'Сохранить исходный расчёт' : 'Сохранить в компании'}</a>
    </>}
    <details className="metric-inputs">
    <summary>Исходные данные</summary>
    <form onSubmit={event => { event.preventDefault(); calculate?.(); }}>
    <fieldset disabled={pending}>
      <div className="metric-fields">{factFields.map(({ key, max, step, unit, label }) =>
        <label key={key}>{label}
          <span><input type="number" min={0} max={max} step={step} placeholder="—" value={draft[key] ?? ''}
            onChange={event => edit({ draft: { ...draft, [key]: event.target.value === '' ? null : event.target.valueAsNumber } })}/>
            <small>{unit}</small></span>
        </label>)}</div>
      <ForecastFields assumptions={session.assumptions} updateAssumptions={assumptions => edit({ assumptions })}/>
    </fieldset>
    {calculate && <button className="button button-primary" disabled={pending} type="submit">Подтвердить и рассчитать</button>}
    </form>
    </details>
  </section>;
}
