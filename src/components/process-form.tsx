import type { FormEvent, ReactNode } from 'react';
import { ArrowRight, ClipboardList, MessageSquare, SendHorizontal, SlidersHorizontal } from 'lucide-react';
import type { ChatMessage, Draft } from '@/shared/contracts';
import { DIAGNOSTIC_FIELDS, READINESS_OPTIONS } from '@/shared/diagnostic-fields';
import { productName } from '@/lib/brand';
import { defaultAssumptions, factFields, guidedQuestion, moneyLimit, readinessFields, strategyTitles, type WizardSession } from '@/lib/client/diagnostic';
import type { ProjectProfile } from '@/shared/matching';
import { ProjectRequirements } from './project-requirements';

export function InlineNotice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={error ? 'notice notice-error' : 'notice'} role={error ? 'alert' : 'status'}>{children}</div>;
}

export function ChatPanel({ messages, mode, pending, rateLimited, error, onSend, onOpenFacts, demo }: {
  messages: ChatMessage[];
  mode: WizardSession['mode'];
  pending: boolean;
  rateLimited: boolean;
  error: string | null;
  demo: boolean;
  onSend: (content: string) => void;
  onOpenFacts: () => void;
}) {
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = String(new FormData(form).get('message') ?? '').trim();
    if (!pending && !rateLimited && message) { onSend(message); form.reset(); }
  }

  return (
    <section className="panel chat-panel" id="diagnostic-chat" aria-labelledby="chat-title">
      <div className="panel-head">
        <div className="panel-title"><MessageSquare size={20} aria-hidden="true" /><h2 id="chat-title">Интервью</h2></div>
        {mode && <span className="chat-mode">{mode === 'llm' ? 'ИИ' : 'Режим анкеты'}</span>}
      </div>
      <div className="chat-log" role="log" aria-label="Сообщения диагностики" ref={element => { if (element) element.scrollTop = element.scrollHeight; }}>
        <div className="chat-row"><span className="chat-author">{productName}</span><p>
          {demo ? 'Данные демо загружены. Проверьте карточку и запустите расчёт.' :
            'Какой процесс будем оценивать? Расскажите, что делают сотрудники и что вы хотите изменить.'}
        </p></div>
        {messages.map((message, index) => (
          <div className={`chat-row chat-${message.role}`} key={index}>
            <span className="chat-author">{message.role === 'user' ? 'Вы' : productName}</span><p>{message.content}</p>
          </div>
        ))}
        {pending && <p className="muted" role="status">Готовим следующий вопрос…</p>}
      </div>
      {error && <InlineNotice error>{error} Можно продолжить в карточке процесса.</InlineNotice>}
      <form className="chat-compose" onSubmit={send}>
        <label className="sr-only" htmlFor="chat-message">Ваше сообщение</label>
        <input id="chat-message" name="message" maxLength={1000} placeholder="Ваше сообщение…" required />
        <button type="submit" className="button button-primary icon-button" disabled={pending || rateLimited} aria-label="Отправить сообщение"><SendHorizontal size={19} aria-hidden="true" /></button>
      </form>
      <button className="chat-open-facts" type="button" onClick={onOpenFacts}>К фактам <ArrowRight size={16} aria-hidden="true" /></button>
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
