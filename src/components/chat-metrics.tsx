import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { factFields, recommendationTitles, rubles, strategyTitles, type WizardSession } from '@/lib/client/diagnostic';
import { ForecastFields } from './process-form';
import { MoneyChart } from './analysis-report';

const scenarios = { conservative: 'Осторожный', base: 'Базовый', optimistic: 'Оптимистичный' };

export function ChatMetrics({ session, edit, close, matchProject, pending, calculate }: {
  session: WizardSession;
  edit: (changes: Partial<WizardSession>) => void;
  matchProject: () => void;
  close: () => void;
  pending: boolean;
  calculate?: () => void;
}) {
  const [scenario, setScenario] = useState<keyof typeof scenarios>('base');
  const { draft, report } = session;
  const result = report?.result;
  const selected = result?.variants.find(item => item.strategy === result.recommendation);
  const forecast = selected && selected.strategy !== 'baseline' ? selected[scenario] : undefined;
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (result) panel.current?.scrollTo({ top: 0 });
  }, [result]);
  const rows = result?.variants.map(v => ({
    strategy: v.strategy, name: v.strategy === 'ai' ? 'ИИ' : v.strategy === 'baseline' ? 'Как есть' : 'Авто',
    year: v[scenario].netYear,
  }));
  return <aside ref={panel} className="metrics" aria-label="Показатели и сравнение">
    <div className="metric-title"><h2>{result ? 'Сравнение' : 'Показатели'}</h2><button onClick={close} aria-label="Вернуться в чат"><X size={20}/></button></div>
    <p>{draft.process || 'Уточняем задачу'}</p>
    {result && rows && <>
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
      <h3>Чистый эффект за первый год</h3>
      <div className="scenario-switch">{(Object.keys(scenarios) as (keyof typeof scenarios)[]).map(key =>
        <button key={key} aria-pressed={key === scenario} onClick={() => setScenario(key)}>{scenarios[key]}</button>)}</div>
      <MoneyChart data={rows}/>
      {rows.map(row => <div className="metric-row" key={row.strategy}>
        {strategyTitles[row.strategy]}<strong>{rubles.format(row.year)}</strong>
      </div>)}
      <a className="button button-primary" href="/entrepreneur?save=1">Сохранить в компании</a>
      {!session.collectingProject && forecast && <button className="button button-outline" disabled={pending}
        onClick={matchProject}>Подобрать исполнителя</button>}
    </>}
    {result && <h3 className="inputs-title">Исходные данные</h3>}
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
  </aside>;
}
