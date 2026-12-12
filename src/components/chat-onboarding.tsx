import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { industries, tasks } from '@/shared/matching';
import { parseBusiness, type ChatBusiness } from '@/lib/client/chat-workspace';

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

  return <section className="conversation chat-setup" aria-labelledby="setup-title">
    <h1 id="setup-title">Расскажите о бизнесе</h1>
    <p>Роса учтёт эти данные в вопросах и при подборе исполнителя.</p>
    <form onSubmit={submit}>
      <label>Название компании <span>(по желанию)</span>
        <input name="company" maxLength={120} defaultValue={company ?? initial?.company} />
      </label>
      <label>Отрасль
        <select name="industry" required defaultValue={initial?.industry ?? ''}>
          <option value="" disabled>Выберите отрасль</option>
          {Object.entries(industries).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label>Какой процесс разберём
        <select name="task" required defaultValue={initial?.task ?? ''}>
          <option value="" disabled>Выберите направление</option>
          {Object.entries(tasks).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          <option value="other">Другой процесс</option>
        </select>
      </label>
      <label>Чем занимается бизнес <span>(по желанию)</span>
        <input name="activity" maxLength={200} defaultValue={initial?.activity} placeholder="Например, доставляем заказы по городу" />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="setup-actions">
        <button className="button button-primary" type="submit">Начать чат <ArrowRight size={17} aria-hidden="true" /></button>
        {back && <button className="button button-outline" type="button" onClick={back}><ArrowLeft size={17} aria-hidden="true" /> Назад</button>}
      </div>
    </form>
  </section>;
}
