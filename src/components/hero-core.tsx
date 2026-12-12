'use client';

import { useScrollSteps } from '@/lib/client/use-scroll-steps';

const phases = [
  ['Процесс', 'Опишите задачу своими словами', 'Например, «менеджеры вручную разбирают входящие заявки». Роса уточнит объём работы и затраты. Вы проверите цифры перед расчётом.'],
  ['Готовность', 'Проверьте условия для запуска', 'Есть ли доступ к данным, кто отвечает за процесс и можно ли подключить ваши системы? Если что-то неизвестно, оставьте вопрос открытым.'],
  ['Экономика', 'Сравните три подхода', 'Посмотрите, сколько можно сэкономить за год с учётом внедрения и поддержки. Вариант с ручной работой служит точкой отсчёта.'],
  ['Симулятор', 'Поменяйте исходные цифры', 'Проверьте, как рост числа заявок, новая ставка или цена внедрения влияют на срок окупаемости и выбор стратегии.'],
  ['Паспорт', 'Получите план пилота', 'Для выгодного варианта Роса составит черновик ТЗ и предложит критерии проверки. Если запуск стоит отложить, вы получите следующие шаги.'],
];

export function HeroCore() {
  const { track, index: active, select } = useScrollSteps(phases.length);
  return (
    <div ref={track} id="how" className="rosa-reel rosa-how-reel">
    <section className="rosa-method rosa-wrap" aria-labelledby="how-title">
      <h2 id="how-title">Как работает Роса</h2>
      <div className="rosa-method-body">
        <div className="rosa-phases" role="group" aria-label="Этапы диагностики">
          {phases.map(([title], i) => <button key={title} type="button" aria-pressed={i===active}
            aria-controls="phase-description" onClick={() => select(i)}>
            <span>0{i+1}</span>{title}
          </button>)}
        </div>
        <div className="rosa-phase" id="phase-description" aria-live="polite">
          <svg viewBox="-180 -100 360 200" fill="none" stroke="currentColor" aria-hidden="true">
            {Array.from({ length: 44 }, (_, i) => {
              const t = i / 43;
              return <ellipse key={i} cx={0} cy={0} rx={68} ry={23 + 15 * Math.cos(t*Math.PI)} style={{
                transform:`translate(${(t-.5)*208}px,${Math.sin(Math.PI * (t*(active+1) + active*.43))*25}px) rotate(${(t-.5)*(125+75*active)+90}deg)`,
                transitionDelay:`${i*6}ms`,
              }} />;
            })}
          </svg>
          <div key={active} className="rosa-explanation" data-label={phases[active][0]}><h3>{phases[active][1]}</h3>
          <p>{phases[active][2]}</p></div>
        </div>
      </div>
    </section>
    </div>
  );
}
