import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, ArrowUp, ClipboardList, SlidersHorizontal } from 'lucide-react';
import type { ChatMessage, Draft } from '@/shared/contracts';
import { DIAGNOSTIC_FIELDS, READINESS_OPTIONS } from '@/shared/diagnostic-fields';
import { productName } from '@/lib/brand';
import { defaultAssumptions, factFields, guidedQuestion, moneyLimit, readinessFields, strategyTitles, type WizardSession } from '@/lib/client/diagnostic';
import type { ProjectProfile } from '@/shared/matching';
import { ProjectRequirements } from './project-requirements';
import { BrandMark } from './brand';
import './interview-chat.css';

export function InlineNotice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={error ? 'notice notice-error' : 'notice'} role={error ? 'alert' : 'status'}>{children}</div>;
}

const starters = ['Обработка заявок', 'Проверка документов', 'Подготовка отчётов'];
const quickAnswers = {
  monthlyVolume: [100, 500, 1000, 2000],
  minutesPerItem: [5, 10, 15, 30],
  hourlyCost: [500, 750, 1000, 1500],
  budget: [0, 50000, 100000, 250000],
};

export function ChatPanel({ messages, mode, pending, rateLimited, error, onSend, onOpenFacts, demo, draft, updateDraft }: {
  messages: ChatMessage[];
  mode: WizardSession['mode'];
  pending: boolean;
  rateLimited: boolean;
  error: string | null;
  demo: boolean;
  draft: Draft;
  updateDraft: (next: Draft) => void;
  onSend: (content: string) => void;
  onOpenFacts: () => void;
}) {
  const log = useRef<HTMLDivElement>(null);
  const local = mode === 'guided' || mode === 'offline';
  const blocked = pending || (!local && rateLimited);
  const hasProcess = Boolean(draft.process?.trim());
  const answered = factFields.filter(({ key }) => draft[key] !== null);
  const progress = answered.length + Number(hasProcess);
  const total = factFields.length + 1;
  const complete = progress === total;
  const next = local && hasProcess ? factFields.find(({ key }) => draft[key] === null) : undefined;
  const opening = !messages.length && !pending;
  const question = !hasProcess ? 'Какой процесс хотите улучшить?'
    : next ? next.question
    : complete ? 'Проверьте готовность к внедрению и подтвердите данные.'
    : 'Расскажите, сколько времени и денег уходит на этот процесс.';

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, pending]);

  function answer(value: string, form: HTMLFormElement | null) {
    if (blocked || !value) return;
    form?.reset();
    if (!local) onSend(value);
    else if (!hasProcess) updateDraft({ ...draft, process: value });
    else if (next) updateDraft({ ...draft, [next.key]: Number(value) });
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
        {pending && <p className="interview-wait"><BrandMark />Готовим следующий вопрос…</p>}
      </div>
      {error && <InlineNotice error>{error} Можно продолжить в анкете.</InlineNotice>}

      {(local || opening) && !pending && <div className="interview-guide">
        {hasProcess && <p className="interview-process">{demo && 'Демопроект · '}{draft.process}</p>}
        {answered.length > 0 && <dl className="interview-summary">
          {answered.map(({ key, label, unit }) => (
            <div key={key}><dt>{label}</dt><dd>{draft[key]?.toLocaleString('ru-RU', { maximumFractionDigits: 10 })} {unit}</dd></div>
          ))}
        </dl>}
        <p className="interview-question" aria-live="polite">{question}</p>
        {!hasProcess && opening && <p className="interview-hint">Опишите задачу своими словами или выберите пример.</p>}
      </div>}

      {!(complete && local) && <form className="interview-form" onSubmit={send}>
        {(!hasProcess && (opening || local) || next) && <div className="interview-suggestions" role="group" aria-label="Быстрые ответы">
          {next ? quickAnswers[next.key].map(value =>
            <button type="button" key={value} onClick={event => answer(String(value), event.currentTarget.form)} disabled={blocked}>{value.toLocaleString('ru-RU')}</button>
          ) : starters.map(text =>
            <button type="button" key={text} onClick={event => answer(text, event.currentTarget.form)} disabled={blocked}>{text}</button>
          )}
        </div>}
        <div className="interview-composer">
          <label htmlFor="chat-message" className="sr-only">{next?.label ?? 'Ваше сообщение'}</label>
          {next ? <>
            <input id="chat-message" name="message" type="number" placeholder="Введите число"
              min={0} max={next.max} step={next.step} inputMode={next.step === 1 ? 'numeric' : 'decimal'} required />
            <span>{next.unit}</span>
          </> : <textarea id="chat-message" rows={2} name="message" maxLength={hasProcess ? 1000 : 300} required
            placeholder={hasProcess ? 'Ваше сообщение…' : 'Например, вручную переношу заявки в CRM'}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }} />}
          <button type="submit" className="interview-send" disabled={blocked} aria-label="Отправить сообщение"><ArrowUp size={23} aria-hidden="true" /></button>
        </div>
      </form>}
      <button type="button" className="interview-check" data-complete={complete} onClick={onOpenFacts}>
        Проверить данные <ArrowRight size={19} aria-hidden="true" />
      </button>
    </section>
  );
}

type Assumptions = typeof defaultAssumptions;

export function ProcessForm({ draft, assumptions, missing, updateDraft, updateAssumptions, onConfirm, pending, error, mode, projectEnabled, projectDraft, enableProject, updateProject }: {
  draft: Draft;
  assumptions: Assumptions;
  missing: string[];
  updateDraft: (draft: Draft) => void;
  updateAssumptions: (assumptions: Assumptions) => void;
  onConfirm: () => void;
  pending: boolean;
  error: string | null;
  mode: WizardSession['mode'];
  projectEnabled: boolean;
  projectDraft: Partial<ProjectProfile>;
  enableProject: (enabled: boolean) => void;
  updateProject: (project: Partial<ProjectProfile>) => void;
}) {
  const needsAnswer = (key: string, value: string | number | boolean | null) => missing.includes(key) && value === null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onConfirm();
  }

  return (
    <form className="panel process-panel" id="diagnostic-facts" onSubmit={submit} aria-labelledby="process-title">
      <div className="panel-head">
        <div className="panel-title"><ClipboardList size={20} aria-hidden="true" /><h2 id="process-title" tabIndex={-1}>Факты процесса</h2></div>
        <span className="fact-progress">{factFields.filter(({ key }) => draft[key] !== null).length} из {factFields.length} заполнены</span>
      </div>
      <div className="panel-body process-body">
        {mode === 'offline' && <InlineNotice>{guidedQuestion(draft)}</InlineNotice>}
        <label className="field">{DIAGNOSTIC_FIELDS.process.label}
          <input value={draft.process ?? ''} data-needs-answer={needsAnswer('process', draft.process?.trim() || null)} maxLength={300} placeholder="Например, обработка входящих заявок" required
            onChange={event => updateDraft({ ...draft, process: event.currentTarget.value || null })} />
        </label>
        <div className="facts-table">
          <div className="facts-table-header" aria-hidden="true"><span>Факт</span><span>Значение</span><span>Статус</span></div>
          {factFields.map(({ key, label, unit, placeholder, step, max }) => (
            <label key={key} className="fact-row">
              <span>{label}{key !== 'monthlyVolume' && <span className="field-unit"> · {unit}</span>}</span>
              <input type="number" inputMode={step === 1 ? 'numeric' : 'decimal'} min={0} max={max} step={step} placeholder={placeholder}
                data-needs-answer={needsAnswer(key, draft[key])} value={draft[key] ?? ''} required
                onChange={event => updateDraft({ ...draft, [key]: event.currentTarget.value === '' ? null : event.currentTarget.valueAsNumber })} />
              <span className="fact-state" data-filled={draft[key] !== null} aria-hidden="true">{draft[key] === null ? 'Нужны данные' : 'Заполнено'}</span>
            </label>
          ))}
        </div>
        <fieldset className="readiness-fields">
          <legend>Готовность к внедрению</legend>
          {readinessFields.map(({ key, label }) => (
            <label className="readiness-field" key={key}>
              <span>{label}</span>
              <select data-needs-answer={needsAnswer(`readiness.${key}`, draft.readiness[key])} value={String(draft.readiness[key])} onChange={event => {
                const value = event.currentTarget.value;
                updateDraft({ ...draft, readiness: { ...draft.readiness, [key]: value === 'null' ? null : value === 'true' } });
              }}>
                {READINESS_OPTIONS.map(option => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}
              </select>
            </label>
          ))}
        </fieldset>
        <ForecastFields assumptions={assumptions} updateAssumptions={updateAssumptions} />
        <ProjectRequirements enabled={projectEnabled} value={projectDraft} enable={enableProject} change={updateProject} />
        {error && <InlineNotice error>{error}</InlineNotice>}
        <button type="submit" className="button button-primary button-interactive process-submit" disabled={pending}>
          <span>{pending ? 'Готовим отчёт…' : projectEnabled ? 'Подтвердить факты и требования' : 'Подтвердить факты'}</span>
          <span className="button-motion" aria-hidden="true"><ArrowRight size={17} /></span>
        </button>
      </div>
    </form>
  );
}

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
