import { useMemo, useState } from 'react';
import { ArrowRight, ChartNoAxesColumn, ChevronDown, CircleCheck, FolderPlus, RotateCcw, SlidersHorizontal, SquarePen } from 'lucide-react';
import { setupLimit } from '@/core/break-even';
import { dataQuality } from '@/core/data-quality';
import { decimal, factFields, recommendationTitles, rubles, strategyTitles, volumeLimit, type WizardSession } from '@/lib/client/diagnostic';
import { ForecastFields } from './process-form';

const scenarios = { conservative: 'Осторожный', base: 'Базовый', optimistic: 'Оптимистичный' };
type Scenario = keyof typeof scenarios;
const scenarioKeys = Object.keys(scenarios) as Scenario[];

type Report = NonNullable<WizardSession['report']>;

function YearChart({ result, scenario, onChange }: {
  result: Report['result'];
  scenario: Scenario;
  onChange: (scenario: Scenario) => void;
}) {
  const values = result.variants.map(item => item[scenario].netYear);
  const min = Math.min(0, ...values);
  const range = Math.max(0, ...values) - min || 1;
  const percent = (value: number) => value / range * 100 + '%';

  return <section className="metrics-chart" aria-label="Чистый эффект за первый год">
    <div className="metrics-chart-head">
      <h3>Чистый эффект за первый год</h3>
      <div className="metrics-switch" role="group" aria-label="Сценарий">
        {scenarioKeys.map(key => <button key={key} type="button" aria-pressed={key === scenario}
          onClick={() => onChange(key)}>{scenarios[key]}</button>)}
      </div>
      <select aria-label="Сценарий" value={scenario} onChange={event => onChange(event.target.value as Scenario)}>
        {scenarioKeys.map(key => <option key={key} value={key}>{scenarios[key]}</option>)}
      </select>
    </div>
    <dl aria-live="polite">
      {result.variants.map(({ strategy, [scenario]: { netYear } }) =>
        <div key={strategy} className="metrics-bar" data-recommended={strategy === result.recommendation}
          data-loss={netYear < 0}>
          <dt>{strategyTitles[strategy]}</dt>
          <dd>
            {rubles.format(netYear)}
            <span className="metrics-track" aria-hidden="true">
              <span style={{ left: percent(Math.min(0, netYear) - min), width: percent(Math.abs(netYear)) }}/>
              <i style={{ left: percent(-min) }}/>
            </span>
          </dd>
        </div>)}
    </dl>
  </section>;
}

export function ChatMetrics({ session, edit, pending, calculate, simulate }: {
  session: WizardSession;
  edit: (changes: Partial<WizardSession>) => void;
  pending: boolean;
  calculate?: () => void;
  simulate: (monthlyVolume: number | null) => void;
}) {
  const [scenario, setScenario] = useState<Scenario>('base');
  const { draft } = session;
  const report = session.simulation ?? session.report;
  const result = report?.result;
  const selected = result?.variants.find(item => item.strategy === result.recommendation);
  const forecast = selected && selected.strategy !== 'baseline' ? selected[scenario] : undefined;
  const [reason, ...details] = result?.reasons[0]?.split('. ') ?? [];
  const quality = useMemo(() => report && dataQuality(report.input, report.result), [report]);
  const limit = report && selected && selected.strategy !== 'baseline' && setupLimit(report.input, selected.strategy);

  return <section className="metrics" aria-label={result ? 'Результаты расчёта' : 'Параметры процесса'}>
    <p className="metrics-process">{draft.process || 'Заполните показатели здесь или расскажите о процессе в чате.'}</p>
    {result && report && <>
      {session.simulation && <div className="metrics-simulated" role="status">
        <span>Прогноз для {decimal.format(report.input.monthlyVolume)} операций в месяц</span>
        <button type="button" className="text-button" disabled={pending} onClick={() => simulate(null)}>
          <RotateCcw size={15} aria-hidden/>Вернуть исходный объём
        </button>
      </div>}
      <div className="metrics-verdict" aria-live="polite">
        <svg viewBox="0 0 220 220" fill="none" stroke="currentColor" aria-hidden="true">
          {Array.from({ length: 20 }, (_, i) =>
            <ellipse key={i} cx="110" cy="110" rx="60" ry="104" transform={'rotate(' + i * 6 + ' 110 110)'}/>)}
        </svg>
        <span>Рекомендация по базовому сценарию</span>
        <h3>{!forecast && details.length ? reason : recommendationTitles[result.recommendation]}</h3>
        {forecast ? <>
          <strong>{rubles.format(forecast.netYear)}</strong>
          <span>{scenarios[scenario]} прогноз за первый год</span>
          <span>{forecast.paybackMonths === null ? 'Не окупается' :
            'Окупаемость за ' + forecast.paybackMonths.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' мес.'}</span>
        </> : <p>{details.length ? details.join('. ') : reason}</p>}
      </div>
      <YearChart result={result} scenario={scenario} onChange={setScenario}/>
      <dl className="metrics-totals">
        <div><dt>Готовность к внедрению</dt><dd>{result.readinessScore}<small> / 100</small></dd></div>
        <div><dt>Затраты на труд в месяц</dt><dd>{rubles.format(result.currentMonthlyLabor)}</dd></div>
      </dl>
      {limit && <p className="metrics-note">Предел цены для окупаемости за год в базовом сценарии — <b>{rubles.format(limit.maxSetupPrice)}</b>.
        С учётом бюджета доступно <b>{rubles.format(limit.affordable)}</b>.</p>}
      {quality && <details className="metrics-detail">
        <summary><CircleCheck size={18} aria-hidden/>Насколько устойчив расчёт<ChevronDown size={17} aria-hidden/></summary>
        <div className="metrics-quality">
          <p>{quality.summary}</p>
          <ul>{quality.detail.map(line => <li key={line}>{line}</li>)}</ul>
          <p>{quality.sensitivity} {quality.assumptions}</p>
        </div>
      </details>}
      <details className="metrics-detail">
        <summary><SlidersHorizontal size={18} aria-hidden/>Проверить другой объём<ChevronDown size={17} aria-hidden/></summary>
        <form className="metrics-simulation" onSubmit={event => {
          event.preventDefault();
          simulate(Number(new FormData(event.currentTarget).get('volume')));
        }}>
          <label className="field">Операций в месяц
            <input key={report.input.monthlyVolume} name="volume" type="number" required min={0} max={volumeLimit} step={1}
              defaultValue={report.input.monthlyVolume} disabled={pending}/>
          </label>
          <button type="submit" className="button button-outline" disabled={pending}>Пересчитать прогноз<ArrowRight size={17} aria-hidden/></button>
        </form>
      </details>
    </>}
    <details className={result ? 'metrics-detail' : 'metrics-editing'} open={!result}>
      <summary><SquarePen size={18} aria-hidden/>Исходные данные<ChevronDown size={17} aria-hidden/></summary>
      <form onSubmit={event => { event.preventDefault(); calculate?.(); }}>
        <fieldset disabled={pending}>
          <div className="metrics-fields">{factFields.map(({ key, max, step, unit, label }) =>
            <label key={key} className="field">{label}
              <span><input type="number" min={0} max={max} step={step} placeholder="—" value={draft[key] ?? ''}
                onChange={event => edit({ draft: { ...draft, [key]: event.target.value === '' ? null : event.target.valueAsNumber } })}/>
                <small>{key === 'monthlyVolume' ? 'оп./мес.' : unit}</small></span>
            </label>)}</div>
          <ForecastFields assumptions={session.assumptions} updateAssumptions={assumptions => edit({ assumptions })}/>
        </fieldset>
        {calculate && <button className="button button-primary" disabled={pending} type="submit">
          <ChartNoAxesColumn size={18} aria-hidden/>Подтвердить и рассчитать
        </button>}
      </form>
    </details>
    {result && <a className="button button-primary" href="/entrepreneur?save=1">
      <FolderPlus size={18} aria-hidden/>{session.simulation ? 'Сохранить исходный расчёт' : 'Сохранить в компании'}
    </a>}
  </section>;
}
