'use client';

import { useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { Draft, Readiness } from '@/shared/contracts';
import { demoVolumes, factFields, integer, readinessFields } from '@/lib/client/diagnostic';
import { companyQuestion, nameAnswer } from '@/lib/client/consultation';
import './quick-interview.css';

type Fact = (typeof factFields)[number];
const processes = ['Обработка входящих заявок', 'Ответы клиентам', 'Проверка документов'];
const questions = {
  monthlyVolume: { title: 'Сколько раз в месяц?', hint: 'Посчитайте все операции за месяц по всей команде.', options: demoVolumes },
  minutesPerItem: { title: 'Сколько минут на одну операцию?', hint: 'Укажите среднее время работы сотрудника.', options: [5, 10, 30] },
  hourlyCost: { title: 'Сколько стоит час работы?', hint: 'Укажите стоимость часа одного сотрудника в рублях.', options: [300, 600, 1000] },
  budget: { title: 'Какой бюджет на внедрение?', hint: 'Сколько вы готовы потратить на запуск решения?', options: [50000, 150000, 300000] },
};
const readinessQuestions: Record<keyof Readiness, string> = {
  baselineMeasured: 'Количество операций и время уже измеряли?',
  dataAvailable: 'Есть примеры работы в цифровом виде?',
  integrationPossible: 'Новый сервис можно подключить к вашей системе?',
  processOwner: 'Есть ответственный за этот процесс?',
  dataAccessAllowed: 'Эти данные разрешено использовать в проекте?',
};
const answers = [['Да', true], ['Нет', false], ['Не знаю', null]] as const;
const readinessStep = factFields.length + 1;

function firstMissing(draft: Draft) {
  if (!draft.process?.trim()) return 0;
  const index = factFields.findIndex(field => draft[field.key] === null);
  return index < 0 ? readinessStep : index + 1;
}

// Keep partially typed decimals in the input, never in the API draft.
function parseNumber(text: string, field: Fact) {
  const clean = text.trim().replace(/[ \u00a0\u202f]/g, '').replace(',', '.');
  if (!(field.step === 1 ? /^\d+$/ : /^\d+(?:\.\d+)?$/).test(clean)) return null;
  const value = Number(clean);
  return value <= field.max ? value : null;
}

type Props = { draft: Draft; updateDraft: (next: Draft) => void; companyName?: string; onReview: (name: string) => void };

export function QuickInterview({ draft, companyName, updateDraft, onReview }: Props) {
  const [name, setName] = useState('');
  const total = readinessStep + (companyName?.trim() ? 1 : 2);
  const [position, setPosition] = useState(() => firstMissing(draft));
  const step = firstMissing(draft) < readinessStep ? Math.min(position, firstMissing(draft)) : position;
  const field = factFields[step - 1];
  const ready = step === readinessStep;
  const naming = step > readinessStep;
  const [raw, setRaw] = useState<string | null>(null);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const value = field ? draft[field.key] : draft.process;
  const question = field ? questions[field.key] : null;
  const title = naming ? companyQuestion : ready ? 'Всё готово к запуску?' : question?.title ?? 'Что хотите упростить?';

  function go(next: number, keepTyping = false) {
    setRaw(null);
    setError('');
    setPosition(next);
    requestAnimationFrame(() => {
      const target = keepTyping && input.current ? input.current : heading.current;
      target?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'nearest' });
    });
  }

  function edit(text: string) {
    setRaw(text);
    setError('');
    updateDraft(field ? { ...draft, [field.key]: parseNumber(text, field) }
      : { ...draft, process: text.trim() || null });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) return companyName?.trim() ? onReview(companyName.trim()) : go(step + 1);
    if (naming) {
      const confirmed = nameAnswer(name);
      if (!confirmed) { setError('Укажите название компании для паспорта.'); return; }
      return onReview(confirmed);
    }
    if (value === null || value === '') {
      setError(field
        ? `Введите ${field.step === 1 ? 'целое число' : 'число'} от 0 до ${integer.format(field.max)}.`
        : 'Опишите задачу или выберите один из примеров.');
      input.current?.focus();
      return;
    }
    go(step + 1, document.activeElement === input.current);
  }

  return <form className="quick-interview" onSubmit={submit} aria-labelledby="quick-question">
    <div className="quick-progress">
      <span>Шаг {step + 1} из {total}</span>
      <div aria-hidden="true">{Array.from({ length: total }, (_, i) =>
        <i key={i} data-active={i <= step} />)}</div>
    </div>
    <div key={step} className={ready ? 'quick-stage' : 'quick-stage quick-illustrated'}>
      <h2 tabIndex={-1} ref={heading} id="quick-question">{title}</h2>
      {naming ? <>
        <div className="quick-answer">
          <input aria-labelledby="quick-question" maxLength={120} value={name} placeholder="Например, Северный берег"
            onChange={event => { setName(event.target.value); setError(''); }} />
        </div>
        {error && <p role="alert">{error}</p>}
      </> : ready ? <>
        <p>Если сомневаетесь, оставьте «Не знаю».</p>
        <div className="quick-checks">
          {readinessFields.map(({ key }) => <fieldset key={key}>
            <legend>{readinessQuestions[key]}</legend>
            <div>{answers.map(([label, choice]) => <label key={label}>
              <input type="radio" name={key} value={String(choice)} checked={draft.readiness[key] === choice}
                onChange={() => updateDraft({ ...draft, readiness: { ...draft.readiness, [key]: choice } })} />
              <span>{label}</span>
            </label>)}</div>
          </fieldset>)}
        </div>
      </> : <>
        <p id="quick-hint">{question?.hint ?? 'Опишите один процесс или выберите пример.'}</p>
        <div className="quick-answer">
          <input ref={input} aria-labelledby="quick-question" aria-describedby={error ? 'quick-error' : 'quick-hint'}
            aria-invalid={Boolean(error)} maxLength={field ? 30 : 300} autoComplete="off"
            inputMode={!field ? 'text' : field.step === 1 ? 'numeric' : 'decimal'} enterKeyHint="next"
            placeholder={field ? 'Своё значение' : 'Например, сверку счетов'}
            value={raw ?? value ?? ''} onChange={event => edit(event.target.value)} />
          {field && <span>{field.unit}</span>}
        </div>
        {error && <p id="quick-error" role="alert">{error}</p>}
        <div className="quick-options" role="group" aria-label="Быстрые ответы">
          {(question?.options ?? processes).map(option => <button key={option} type="button" onClick={() => {
            updateDraft(typeof option === 'number' ? { ...draft, [field.key]: option } : { ...draft, process: option });
            go(step + 1);
          }}>{typeof option === 'number' ? integer.format(option) : option}</button>)}
        </div>
      </>}
    </div>
    <div className="quick-controls">
      {step > 0 && <button className="quick-back" type="button" onClick={() => go(step - 1)}>
        <ArrowLeft size={17} aria-hidden="true" />Назад
      </button>}
      <button className="quick-next" type="submit">{step === total - 1 ? 'Проверить данные' : 'Далее'}<ArrowRight size={19} aria-hidden="true" /></button>
    </div>
  </form>;
}
