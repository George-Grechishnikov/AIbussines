import { ArrowRight, Check, ClipboardList, BarChart3, FileText } from 'lucide-react';
import type { Draft } from '@/shared/contracts';
import { decimal, factFields, integer } from '@/lib/client/diagnostic';

export function ProjectOverview({ draft, demo, hasReport, onStart, onOpenFacts, onOpenDemo }: {
  draft: Draft;
  demo: boolean;
  hasReport: boolean;
  onStart: () => void;
  onOpenFacts: () => void;
  onOpenDemo: () => void;
}) {
  const count = factFields.filter(({ key }) => draft[key] !== null).length;

  return (
    <div className="overview-grid">
      <section className="overview-start">
        <h2>Стоит ли менять процесс?</h2>
        <p>Сравните ручную работу, автоматизацию и вариант с ИИ.</p>
        <button type="button" className="button button-primary" onClick={onStart}>
          {count > 0 && !demo ? 'Продолжить диагностику' : 'Начать диагностику'}
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      </section>
      <section className="panel overview-baseline">
        <h2>Текущий процесс</h2>
        {draft.minutesPerItem !== null ? (
          <><strong>{decimal.format(draft.minutesPerItem)} <small>мин</small></strong>
            <p>на одну операцию{draft.monthlyVolume !== null ? ` · ${integer.format(draft.monthlyVolume)} операций в месяц` : ''}</p></>
        ) : <p>Трудозатраты появятся после заполнения карточки.</p>}
        <button type="button" className="text-button" onClick={onOpenFacts}>Открыть исходные данные</button>
      </section>
      <section className="panel overview-path">
        <h2>Путь проекта</h2>
        <ol>
          <li><ClipboardList size={17} aria-hidden="true" /><div><strong>Диагностика</strong><p>Интервью и подтверждение фактов.</p></div></li>
          <li><BarChart3 size={17} aria-hidden="true" /><div><strong>Сравнение</strong><p>Прогноз затрат и окупаемости.</p></div>{hasReport && <Check size={17} aria-label="Рассчитано" />}</li>
          <li><FileText size={17} aria-hidden="true" /><div><strong>Паспорт</strong><p>План проверки выбранного варианта.</p></div></li>
        </ol>
      </section>
      <aside className="panel overview-progress">
        <h2>Исходные данные</h2>
        <p>{count} из {factFields.length} числовых полей заполнены</p>
        <div className="fact-dots" aria-hidden="true">
          {factFields.map(({ key }) => <i key={key} data-filled={draft[key] !== null} />)}
        </div>
        {demo ? <span className="overview-demo">Демонстрационные исходные данные</span> :
          <button type="button" className="button button-outline" onClick={onOpenDemo}>Загрузить демо</button>}
      </aside>
    </div>
  );
}
