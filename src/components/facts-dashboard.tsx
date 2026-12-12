import { useState } from 'react';
import { ArrowRight, Check, CircleHelp, Clock3, Gauge, Layers3, MessageCircle, Wallet, X } from 'lucide-react';
import { assessReadiness } from '@/core/readiness';
import { decimal, integer, rubles, type WizardSession } from '@/lib/client/diagnostic';
import { reviewReady } from '@/lib/client/brief';
import { InlineNotice } from './process-form';
import './facts-dashboard.css';

const criteria = [
  ['baselineMeasured', 'Замеры процесса'], ['dataAvailable', 'Цифровые данные'],
  ['integrationPossible', 'Интеграция'], ['processOwner', 'Ответственный'],
  ['dataAccessAllowed', 'Доступ разрешён'],
] as const;
const amounts = (n: number | null, unit: string) => n === null ? '—' : decimal.format(n) + ' ' + unit;
const money = (n: number | null) => n === null ? '—' : rubles.format(n);

function Workload({ hours }: { hours: number | null }) {
  // Eighty tiles, with a larger unit for high volumes. A partial tile represents a partial shift.
  const shifts = (hours ?? 0) / 8;
  const scale = Math.max(1, Math.ceil(shifts / 80));
  return <>
    <div className="work-tiles" aria-hidden="true">
      {Array.from({ length: 80 }, (_, i) =>
        <i key={i}><b style={{ width: Math.min(1, Math.max(0, shifts / scale - i)) * 100 + '%' }} /></i>)}
    </div>
    <div className="tile-caption">
      <span>{hours === null ? 'Нужны объём и время операции' : 'Смен по 8 ч · ' + decimal.format(shifts)}</span>
      <span>1 блок = {integer.format(scale * 8)} ч</span>
    </div>
  </>;
}

type Props = {
  session: WizardSession; pending: boolean; error: string | null;
  confirm: () => void; chat: () => void;
};

export function FactsDashboard({ session, pending, error, confirm, chat }: Props) {
  const [annual, setAnnual] = useState(false);
  const { draft, companyName, demo } = session;
  const { monthlyVolume, minutesPerItem, hourlyCost, budget, readiness } = draft;
  const volume = monthlyVolume === null ? null : monthlyVolume * (annual ? 12 : 1);
  const hours = volume === null || minutesPerItem === null ? null : volume * minutesPerItem / 60;
  const cost = hours === null || hourlyCost === null ? null : hours * hourlyCost;
  const perItem = minutesPerItem === null || hourlyCost === null ? null : minutesPerItem * hourlyCost / 60;
  const { score, knownWeight } = assessReadiness(readiness);
  const maximum = Math.max(cost ?? 0, budget ?? 0, 1);
  const ready = reviewReady(session) || !!session.report;
  const period = annual ? 'за год' : 'в месяц';
  return <section className="facts-board" aria-labelledby="facts-heading">
    <header>
      <div>
        <p>{companyName || (demo ? 'Демопроект' : 'Данные диагностики')}</p>
        <h2 id="facts-heading">{draft.process || 'Ваш процесс'}</h2>
      </div>
      <div className="segmented" role="group" aria-label="Период оценки">
        <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)}>Месяц</button>
        <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)}>Год</button>
      </div>
    </header>
    <div className="facts-plots">
      <article className="workload-plot">
        <h3><Clock3 />Нагрузка команды {period}</h3>
        <strong className="plot-number">{amounts(hours, 'ч')}</strong>
        <Workload hours={hours} />
      </article>
      <article>
        <h3><Layers3 />Стоимость труда {period}</h3>
        <strong className="plot-number">{money(cost)}</strong>
        <dl className="unit-costs">
          <div><dt>Операций {period}</dt><dd>{volume === null ? '—' : integer.format(volume)}</dd></div>
          <div><dt>Время на операцию</dt><dd>{amounts(minutesPerItem, 'мин')}</dd></div>
          <div><dt>Ставка за час</dt><dd>{money(hourlyCost)}</dd></div>
          <div><dt>Стоимость операции</dt><dd>{amounts(perItem, '₽')}</dd></div>
        </dl>
      </article>
      <article className="budget-plot">
        <h3><Wallet />Бюджет и затраты</h3>
        {([['Разовый бюджет внедрения', budget], ['Стоимость труда ' + period, cost]] as const).map(([label, amount]) =>
          <div className="cost-bar" key={label}>
            <div><span>{label}</span><strong>{money(amount)}</strong></div>
            <div aria-hidden="true"><i style={{width: (amount ?? 0) / maximum * 100 + '%'}} /></div>
          </div>)}
        <p>{budget !== null && cost !== null && cost > 0
          ? 'Бюджет равен затратам на ' + decimal.format(budget / cost * (annual ? 12 : 1)) + ' мес. текущей работы.'
          : 'Затраты рассчитаны по времени работы и ставке за час.'}</p>
      </article>
      <article>
        <h3><Gauge />Готовность к внедрению</h3>
        <div className="readiness-plot">
          <div className="score-ring" style={{ background: 'conic-gradient(var(--color-brand) ' + score + '%, var(--surface) 0)' }}>
            <div><strong>{knownWeight ? score : '—'}</strong><span>из 100</span></div>
          </div>
          <ul>{criteria.map(([key, label]) => {
            const answer = readiness[key];
            const Icon = answer === true ? Check : answer === false ? X : CircleHelp;
            return <li key={key} data-value={String(answer)}>
              <Icon aria-hidden="true" /><span className="sr-only">{answer === null ? 'Неизвестно' : answer ? 'Да' : 'Нет'}. </span>{label}
            </li>;
          })}</ul>
        </div>
      </article>
    </div>
    {annual && <p className="facts-note">Оценка за 12 месяцев при постоянных объёме, времени и ставке. Бюджет внедрения разовый.</p>}
    {error && <InlineNotice error>{error}</InlineNotice>}
    <footer>
      {ready ? <button className="button button-outline" onClick={chat}><MessageCircle size={17} />К чату</button>
        : <p>{pending ? 'Обновляем показатели…' : 'Ответьте на оставшиеся вопросы в чате.'}</p>}
      <button className="button button-primary" disabled={pending} onClick={ready ? confirm : chat}>
        {ready ? 'Подтвердить и сравнить' : 'Продолжить в чате'} <ArrowRight size={18} />
      </button>
    </footer>
  </section>;
}
