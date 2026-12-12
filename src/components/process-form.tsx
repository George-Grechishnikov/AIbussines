import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, ArrowUp, SlidersHorizontal } from 'lucide-react';
import { starting, startChoices } from '@/lib/client/consultation';
import { asksName, reviewReady, asksGoal, history, promptFor, skip } from '@/lib/client/brief';
import { nextStep } from '@/lib/client/interview';
import { productName } from '@/lib/brand';
import { defaultAssumptions, factFields, moneyLimit, strategyTitles, type WizardSession } from '@/lib/client/diagnostic';
import { BrandMark } from './brand';
import './interview-chat.css';

export function InlineNotice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={error ? 'notice notice-error' : 'notice'} role={error ? 'alert' : 'status'}>{children}</div>;
}

export function ChatPanel({ session, pending, rateLimited, error, onSend, onOpenFacts, onTest }: {
  session: WizardSession;
  pending: boolean;
  rateLimited: boolean;
  error: string | null;
  onSend: (content: string) => void;
  onOpenFacts: () => void;
  onTest: () => void;
}) {
  const log = useRef<HTMLDivElement>(null);
  const { mode, draft } = session;
  const messages = history(session);
  const blocked = pending || rateLimited;
  const step = nextStep(session);
  const progress = factFields.filter(({key}) => draft[key] !== null).length + Number(!!draft.process);
  const total = factFields.length + 1;
  const complete = reviewReady(session);
  const choices = starting(session) ? startChoices : asksGoal(session) ? [skip] : step.choices;
  const current = promptFor(session);
  const showPrompt = !pending && !complete && (!session.report || asksName(session)) && (!!draft.process || !!session.context)
    && !messages.at(-1)?.content.endsWith(current);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, pending]);

  function answer(value: string, form: HTMLFormElement | null) {
    if (blocked || !value) return;
    form?.reset();
    onSend(value);
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = String(new FormData(form).get('message') ?? '').trim();
    answer(value, form);
  }

  return (
    <section className="interview-chat" id="diagnostic-chat" aria-labelledby="chat-title">
      <header className="interview-heading">
        <h2 id="chat-title"><BrandMark />{productName}</h2>
        {mode && <span>{mode === 'llm' ? 'ИИ' : mode === 'offline' ? 'Без сети' : 'Анкета без ИИ'}</span>}
        <div className="interview-progress">
          <span>Факты {progress} из {total}</span>
          <div aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} data-active={i < progress} />)}</div>
        </div>
      </header>

      <div className="interview-log" role="log" aria-label="История диалога" ref={log}>
        {messages.map(({ role, content }, i) => (
          <div className="interview-message" key={i} data-role={role}>
            {role === 'assistant' && <BrandMark />}
            <p><span className="sr-only">{role === 'user' ? 'Вы. ' : productName + '. '}</span>{content}</p>
          </div>
        ))}
        {showPrompt && <div className="interview-message" data-role="assistant"><BrandMark /><p>{current}</p></div>}
        {pending && <p className="interview-wait"><BrandMark />Готовим следующий вопрос…</p>}
      </div>
      {error && <InlineNotice error>{error} Можно продолжить в анкете.</InlineNotice>}

      <form className="interview-form" onSubmit={send}>
        <div className="interview-suggestions" role="group" aria-label="Быстрые ответы">
          {!complete && !starting(session) && !asksName(session) && <button type="button" className="test-link" onClick={onTest} disabled={pending}>Пройти тест</button>}
          {choices.map(value => <button type="button" key={value} className={value === startChoices[0] ? "test-link" : undefined} onClick={event => answer(value, event.currentTarget.form)} disabled={blocked}>{value}</button>)}
        </div>
        <div className="interview-composer">
          <label htmlFor="chat-message" className="sr-only">Ваше сообщение</label>
          <textarea id="chat-message" rows={2} name="message" maxLength={4000} required
            placeholder={asksName(session) ? 'Название компании' : session.report || complete ? 'Что хотите уточнить у Росы?' : draft.process ? 'Ваш ответ…' : 'Например, у нас отель. Администраторы вручную переносят заявки в таблицу…'}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }} />
          <button type="submit" className="interview-send" disabled={blocked} aria-label="Отправить сообщение"><ArrowUp size={23} aria-hidden="true" /></button>
        </div>
      </form>
      <button type="button" className="interview-check" data-complete={complete} onClick={onOpenFacts}>
        {complete ? 'Открыть инфографику' : 'Посмотреть инфографику'} <ArrowRight size={19} aria-hidden="true" />
      </button>
    </section>
  );
}

type Assumptions = typeof defaultAssumptions;

export function ForecastFields({ assumptions, updateAssumptions }: {
  assumptions: Assumptions;
  updateAssumptions: (value: Assumptions) => void;
}) {
  return (
    <details className="assumptions" onInvalid={event => { event.currentTarget.open = true; }}>
      <summary><SlidersHorizontal size={17} aria-hidden="true" /> Прогнозные допущения</summary>
      <div className="assumptions-body">
        <p className="muted">Начальные значения взяты из демо-кейса. Замените их на оценки для вашего процесса.</p>
        <label className="field">Реализация экономии, %
          <input type="number" min={0} max={100} step="any" value={+(assumptions.realizationFactor * 100).toFixed(8)}
            onChange={event => updateAssumptions({ ...assumptions, realizationFactor: Number(event.currentTarget.value) / 100 })} />
        </label>
        {(['automation', 'ai'] as const).map(strategy => {
          const value = assumptions[strategy];
          return <fieldset key={strategy} className="strategy-assumptions">
            <legend>{strategyTitles[strategy]}</legend>
            <div className="field-grid">
              <label className="field">Внедрение, ₽<input type="number" min={0} max={moneyLimit} step="any" value={value.setupCost}
                onChange={event => updateAssumptions({ ...assumptions, [strategy]: { ...value, setupCost: Number(event.currentTarget.value) } })} /></label>
              <label className="field">Расходы в месяц, ₽<input type="number" min={0} max={moneyLimit} step="any" value={value.monthlyCost}
                onChange={event => updateAssumptions({ ...assumptions, [strategy]: { ...value, monthlyCost: Number(event.currentTarget.value) } })} /></label>
              <label className="field">Сокращение времени, %<input type="number" min={0} max={100} step="any" value={+(value.timeReduction * 100).toFixed(8)}
                onChange={event => updateAssumptions({ ...assumptions, [strategy]: { ...value, timeReduction: Number(event.currentTarget.value) / 100 } })} /></label>
              <label className="choice-field"><input type="checkbox" checked={value.qualityMeetsTarget}
                onChange={event => updateAssumptions({ ...assumptions, [strategy]: { ...value, qualityMeetsTarget: event.currentTarget.checked } })} />
                Соответствует требованиям качества</label>
            </div>
          </fieldset>;
        })}
      </div>
    </details>
  );
}
