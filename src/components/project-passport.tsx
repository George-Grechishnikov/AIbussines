import { ArrowLeft, FileText, ListChecks, Printer } from 'lucide-react';
import type { PassportResponse } from '@/shared/contracts';
import { decimal, integer, recommendationTitles, rubles, type Report, type WizardSession } from '@/lib/client/diagnostic';
import { InlineNotice } from './process-form';
import { formats } from '@/shared/matching';

function Brief({ session, report }: { session?: Pick<WizardSession, 'companyName' | 'context' | 'objective'>; report: Report }) {
  const { input, result } = report;
  return <section className="passport-brief">
    {session?.companyName && <><h3>Компания</h3><p>{session.companyName}</p></>}
    {session?.context && <><h3>Компания и текущая проблема</h3><p>{session.context}</p></>}
    {session?.objective && <><h3>Цель проекта</h3><p>{session.objective}</p></>}
    <h3>Исходные данные</h3>
    <dl>{[
      ['Операций в месяц', integer.format(input.monthlyVolume)],
      ['На одну операцию', decimal.format(input.minutesPerItem) + ' мин'],
      ['Стоимость часа', rubles.format(input.hourlyCost)],
      ['Бюджет внедрения', rubles.format(input.budget)],
      ['Готовность', integer.format(result.readinessScore) + ' из 100'],
    ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </section>;
}

export function ProjectPassport({ data, error, pending, retry, back, backLabel = 'К отчёту', session, report }: {
  session?: Pick<WizardSession, 'companyName' | 'context' | 'objective'>;
  report?: Report | null;
  data: PassportResponse | null;
  error: string | null;
  pending: boolean;
  retry: () => void;
  back: () => void;
  backLabel?: string;
}) {
  return (
    <>
      <div className="passport-actions print-hidden">
        <button type="button" className="button button-outline" onClick={back}><ArrowLeft size={17} aria-hidden="true" /> {backLabel}</button>
        {data && (data.passport || report) && <button type="button" className="button button-primary" onClick={() => window.print()}><Printer size={17} aria-hidden="true" /> Распечатать / сохранить PDF</button>}
      </div>
      {pending && <section className="panel panel-body" role="status">Готовим рекомендации…</section>}
      {error && <div className="passport-error"><InlineNotice error>{error}</InlineNotice><button type="button" className="button button-outline" onClick={retry}>Попробовать ещё раз</button></div>}
      {data && (
        <div className="passport-grid">
          {!data.passport && report && <article className="panel passport-doc">
            <div className="panel-head"><FileText size={21} /><div>
              <h2>{report.input.process}</h2><p>Паспорт проекта · предварительная оценка</p>
            </div></div>
            <div className="panel-body">
              <strong>{recommendationTitles[report.result.recommendation]}</strong>
              <Brief session={session} report={report} />
              <h3>Решение о пилоте</h3>
              <p>Пока внедрение не рекомендовано. Смету и целевые показатели можно подготовить после повторного расчёта.</p>
            </div>
          </article>}
          {data.passport && <article className="panel passport-doc">
            <div className="panel-head"><div className="panel-icon"><FileText size={21} aria-hidden="true" /></div><div>
              <h2>{data.passport.title}</h2><p>Черновик технического задания</p>
            </div></div>
            <div className="panel-body">
              {report && <Brief session={session} report={report} />}
              <h3>План пилота</h3>
              <p>{data.passport.goal}</p>
              <p className="passport-budget">Оценка бюджета <strong>{rubles.format(data.passport.estimatedBudget)}</strong></p>
              <h3>Требования</h3><ul>{data.passport.requirements.map((item, index) => <li key={index}>{item}</li>)}</ul>
              <h3>Критерии успеха</h3>
              <div className="kpi-grid">
                {data.passport.kpis.map((kpi, index) => (
                  <section key={index} className="kpi">
                    <h4>{kpi.name}</h4>
                    <dl><div><dt>Сейчас</dt><dd>{kpi.baseline}</dd></div><div><dt>Цель</dt><dd>{kpi.target}</dd></div></dl>
                    <p>{kpi.verification}</p>
                  </section>
                ))}
              </div>
              <h3>Допущения</h3><ul>{data.passport.assumptions.map((item, index) => <li key={index}>{item}</li>)}</ul>
              <h3>За рамками пилота</h3><ul>{data.passport.exclusions.map((item, index) => <li key={index}>{item}</li>)}</ul>
            </div>
          </article>}
          <aside className="passport-side">
            {data.nextSteps.length > 0 && <section className="panel">
              <div className="panel-head"><div className="panel-icon"><ListChecks size={20} aria-hidden="true" /></div><h2>Следующие шаги</h2></div>
              <ol className="panel-body next-steps">{data.nextSteps.map((step, index) => <li key={index}>{step}</li>)}</ol>
            </section>}
            {data.matching && <section className="panel print-hidden">
              <div className="panel-head"><div><h2>Подбор исполнителя</h2><p>Демонстрационная экспертная оценка</p></div></div>
              <div className="panel-body">
                <p>Сложность: {data.matching.complexity}/100. Рекомендуемый формат: {formats[data.matching.suggestedFormat]}.</p>
                {data.matching.matches.length === 0 && <p>Подходящих исполнителей в демо-каталоге нет. ТЗ сохранено; уточните требования или расширьте поиск.</p>}
                {data.matching.matches.map(item => <article className="candidate" key={item.id}>
                  <header><div><h3>{item.name}</h3><span>{formats[item.format]}</span></div>
                    <strong aria-label={`Оценка ${item.score} из 100`}>{item.score.toLocaleString('ru-RU', {maximumFractionDigits: 1})}/100</strong>
                  </header>
                  <dl>
                    <div><dt>Внедрение</dt><dd>{rubles.format(item.setupPrice)}</dd></div>
                    <div><dt>Срок</dt><dd>{item.deliveryDays === null ? 'Неизвестен' : `${item.deliveryDays} дн.`}</dd></div>
                    {item.economics && <>
                      <div><dt>После запуска</dt><dd>{rubles.format(item.economics.netMonthly)}/мес.</dd></div>
                      <div><dt>Окупаемость</dt><dd>{item.economics.paybackMonths === null ? 'Не окупается' : decimal.format(item.economics.paybackMonths) + ' мес.'}</dd></div>
                      <div><dt>Предел цены за год</dt><dd>{rubles.format(item.economics.maxSetupPrice)}</dd></div>
                    </>}
                    <div><dt>Прогноз за год</dt><dd>{rubles.format(item.netYear)}</dd></div>
                    <div><dt>Проверено кейсов</dt><dd>{item.verifiedCases}</dd></div>
                  </dl>
                  <details><summary>Как получена оценка</summary>
                    <p>{item.economics?.basis ?? 'Перед выбором повторите анализ с ценой исполнителя.'}</p>
                    <ul>{item.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
                  </details>
                </article>)}
                {data.matching.excluded.length > 0 && <details><summary>Почему остальные не подошли</summary>
                  {data.matching.excluded.map(item => <div key={item.id}><strong>{item.id}</strong><ul>{item.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul></div>)}
                </details>}
              </div>
            </section>}
            {!data.matching && data.passport && data.solutions.length > 0 && <section className="panel print-hidden">
              <div className="panel-head"><div><h2>Условные решения</h2><p>Демонстрационный каталог</p></div></div>
              <div className="solutions panel-body">{data.solutions.map(solution => <article key={solution.id}><h3>{solution.title}</h3>
                <p>{solution.description}</p><p className="muted">{solution.reason}</p></article>)}</div>
            </section>}
          </aside>
        </div>
      )}
    </>
  );
}
