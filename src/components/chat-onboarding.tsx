import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, ChartSpline, Check, ChevronDown, Files, Inbox, MessageCircle, Route, ScanLine } from 'lucide-react';
import { industries, tasks } from '@/shared/matching';
import { parseBusiness, type ChatBusiness } from '@/lib/client/chat-workspace';

const processes = [
  { id: 'requests', icon: Inbox },
  { id: 'documents', icon: Files },
  { id: 'inspection', icon: ScanLine },
  { id: 'forecasting', icon: ChartSpline },
  { id: 'routing', icon: Route },
  { id: 'other', icon: MessageCircle },
] as const;

export function ChatOnboarding({ initial, company, onBusiness, back }: {
  initial: ChatBusiness | null;
  company?: string;
  onBusiness: (business: ChatBusiness) => void;
  back?: () => void;
}) {
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parseBusiness(new FormData(event.currentTarget));
    if (result.success) onBusiness(result.data);
    else setError('Укажите отрасль и направление диагностики.');
  }

  return <section className="chat-onboarding" aria-labelledby="setup-title">
    <div className="business-intro">
      <h1 id="setup-title">Расскажите<br />о бизнесе</h1>
      <p>Выберите отрасль, чтобы Роса учла её в вопросах и при подборе исполнителей. Детали можно обсудить в чате.</p>
    </div>
    <form onSubmit={submit}>
      <label className="business-field">Отрасль
        <span className="industry-select">
          <select name="industry" required defaultValue={initial?.industry ?? ''}>
            <option value="" disabled>Выберите отрасль</option>
            {Object.entries(industries).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <ChevronDown size={18} aria-hidden="true" />
        </span>
      </label>
      <label className="business-field">Компания <small>по желанию</small>
        <input name="company" maxLength={120} autoComplete="organization" defaultValue={company ?? initial?.company} placeholder="Название компании" />
      </label>
      <label className="business-field business-activity">Чем занимаетесь <small>по желанию</small>
        <input name="activity" maxLength={200} defaultValue={initial?.activity} placeholder="Например, доставляем заказы по городу" />
      </label>
      <fieldset>
        <legend>Какой процесс разберём?</legend>
        <div className="business-processes">
          {processes.map(({ id, icon: Icon }) => <label key={id}>
            <input type="radio" name="task" value={id} defaultChecked={(initial?.task ?? 'other') === id} />
            <Icon size={19} aria-hidden="true" />
            <span>{id === 'other' ? 'Другой процесс' : tasks[id]}</span>
            <Check className="process-check" size={17} strokeWidth={2.6} aria-hidden="true" />
          </label>)}
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="business-actions">
        {back && <button className="business-back" type="button" onClick={back}><ArrowLeft size={17} aria-hidden="true" /> Назад</button>}
        <button className="button button-primary" type="submit">Начать чат <ArrowRight size={19} aria-hidden="true" /></button>
      </div>
    </form>
  </section>;
}
