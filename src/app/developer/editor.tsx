import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, BadgeCheck, Check, Link2, Plus, Trash2 } from "lucide-react";
import { profileSchema, caseSchema } from "@/shared/developer-schema";
import type { DeveloperProfile, DeveloperCase } from "@/shared/marketplace";
import { formats, industries, tasks, metrics, taskMetrics, type Task } from "@/shared/matching";

export const strategies = { automation: "Автоматизация", ai: "Искусственный интеллект" };

export function splitTags(value: string) {
  const values = value.split(",").map(token => token.trim()).filter(Boolean);
  return values.filter((tag, i) => values.findIndex(v => v.toLowerCase() === tag.toLowerCase()) === i);
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

function choices(labels: Record<string, string>) {
  return Object.entries(labels).map(([id, label]) => <option value={id} key={id}>{label}</option>);
}

function Chips({ name, label, options, selected }: {
  name: string; label: string; options: Record<string, string>; selected?: string[];
}) {
  return <fieldset>
    <legend>{label}</legend>
    <div className="dev-chips">{Object.entries(options).map(([id, title]) =>
      <label key={id}>
        <input type="checkbox" name={name} value={id} defaultChecked={selected?.includes(id)} />
        <span><Check size={15} />{title}</span>
      </label>)}</div>
  </fieldset>;
}

type EditorProps<T> = {
  initial?: T;
  save: (details: T) => void;
  cancel?: () => void;
  busy: boolean;
  onDirty: () => void;
};

function Editor({ submit, cancel, busy, onDirty, children, error }: Omit<EditorProps<never>, "initial" | "save"> & {
  submit: (form: FormData) => void; children: ReactNode; error: string;
}) {
  return <form className="dev-editor" onChange={onDirty} onSubmit={(event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submit(new FormData(event.currentTarget));
  }}>
    <fieldset disabled={busy}>
      {children}
      {error && <p className="dev-alert" role="alert">{error}</p>}
      <div className="dev-actions">
        <button className="dev-btn" type="submit">{busy ? "Сохраняем…" : "Сохранить черновик"} <ArrowRight /></button>
        {cancel && <button className="dev-link" type="button" onClick={cancel}>Отмена</button>}
      </div>
      <p className="dev-hint">Перед отправкой на проверку вы сможете перечитать черновик.</p>
    </fieldset>
  </form>;
}

export function ProfileEditor({ initial, save, ...props }: EditorProps<DeveloperProfile>) {
  const [error, setError] = useState("");
  function submit(form: FormData) {
    const parsed = profileSchema.safeParse({
      name: text(form, "name"), summary: text(form, "summary"), format: text(form, "format"),
      strategies: form.getAll("strategies"), tasks: form.getAll("tasks"),
      skills: splitTags(text(form, "skills")), integrations: splitTags(text(form, "integrations")),
      availablePeople: Number(form.get("people")), setupPrice: Number(form.get("price")),
      deliveryDays: Number(form.get("days")), support: form.has("support"),
      contactUrl: text(form, "contactUrl") || undefined,
    });
    if (parsed.success) {
      setError("");
      save(parsed.data);
    } else {
      const field = parsed.error.issues[0]?.path[0];
      setError(field === "contactUrl" ? "Введите публичную HTTPS-ссылку для связи." : field === "tasks" ? "Выберите хотя бы одну задачу." : field === "strategies" ? "Укажите направление работы."
        : field === "name" ? "Укажите имя от двух символов." : field === "summary" ? "Расскажите о себе хотя бы в 10 символах."
        : "Проверьте навыки и интеграции. В каждом списке до 60 значений по 120 символов.");
    }
  }

  return <Editor {...props} submit={submit} error={error}>
    <section>
      <h2>О вас</h2>
      <div className="dev-row">
        <label>Имя или название<input name="name" required minLength={2} maxLength={120} defaultValue={initial?.name} placeholder="Алексей Смирнов" /></label>
        <label>Формат работы<select name="format" defaultValue={initial?.format}>{choices(formats)}</select></label>
      </div>
      <label>Чем вы занимаетесь<textarea name="summary" required minLength={10} maxLength={2000} defaultValue={initial?.summary} rows={3}
        placeholder="Например, помогаю отделам продаж быстрее обрабатывать заявки из почты и мессенджеров." /></label>
      <label>Публичная ссылка для связи<input type="url" name="contactUrl" maxLength={1200} defaultValue={initial?.contactUrl} placeholder="https://t.me/username" /></label>
      <p className="dev-hint">Укажите ссылку, по которой заказчики смогут связаться с вами после публикации профиля.</p>
    </section>
    <section>
      <h2>Специализация</h2>
      <Chips label="Направления" name="strategies" options={strategies} selected={initial?.strategies} />
      <Chips label="Какие задачи решаете" name="tasks" options={tasks} selected={initial?.tasks} />
      <div className="dev-row">
        <label>Навыки<input name="skills" defaultValue={initial?.skills.join(", ")} placeholder="Python, SQL, NLP" /></label>
        <label>Интеграции<input name="integrations" defaultValue={initial?.integrations.join(", ")} placeholder="1С, Битрикс24" /></label>
      </div>
      <p className="dev-hint">Оба списка необязательны. Разделяйте значения запятыми.</p>
    </section>
    <section>
      <h2>Условия внедрения</h2>
      <div className="dev-row">
        <label>Стоимость, ₽<input type="number" name="price" required min={0} max={1000000000} step="any" defaultValue={initial?.setupPrice} /></label>
        <label>Срок, дней<input type="number" name="days" required min={1} max={3650} defaultValue={initial?.deliveryDays} /></label>
        <label>Человек на проект<input type="number" name="people" required min={1} max={1000} defaultValue={initial?.availablePeople ?? 1} /></label>
      </div>
      <label className="dev-check"><input type="checkbox" name="support" defaultChecked={initial?.support} /> Поддержка после запуска</label>
    </section>
  </Editor>;
}

export function CaseEditor({ initial, save, ...props }: EditorProps<DeveloperCase>) {
  const [task, setTask] = useState<Task | "">(initial?.task ?? "");
  const [links, setLinks] = useState(initial?.evidenceUrls ?? [""]);
  const [measured, setMeasured] = useState(Boolean(initial?.result));
  const [error, setError] = useState("");

  function submit(form: FormData) {
    const parsed = caseSchema.safeParse({
      title: text(form, "title"), task, industry: text(form, "industry"),
      contribution: text(form, "contribution"), evidenceUrls: links.map(url => url.trim()),
      result: measured ? { metric: text(form, "metric"), percent: Number(form.get("percent")) } : null,
    });
    if (parsed.success) {
      setError("");
      save(parsed.data);
    } else {
      const field = parsed.error.issues[0]?.path[0];
      setError(field === "evidenceUrls" ? "Укажите HTTPS-ссылки без логинов и паролей. Удалите пустые строки."
        : field === "title" ? "В названии нужно хотя бы три символа." : "Опишите свой вклад хотя бы в 10 символах.");
    }
  }

  return <Editor {...props} submit={submit} error={error}>
    <section>
      <h2>О проекте</h2>
      <label>Название кейса<input name="title" required minLength={3} maxLength={140} defaultValue={initial?.title} placeholder="Распознавание накладных для сети магазинов" /></label>
      <div className="dev-row">
        <label>Отрасль<select name="industry" required defaultValue={initial?.industry ?? ""}>
          <option value="" disabled>Выберите отрасль</option>{choices(industries)}
        </select></label>
        <label>Задача<select required value={task} onChange={e => setTask(e.target.value as Task)}>
          <option value="" disabled>Выберите задачу</option>{choices(tasks)}
        </select></label>
      </div>
      <label>Ваша роль и вклад команды<textarea name="contribution" required minLength={10} maxLength={2000} defaultValue={initial?.contribution} rows={4}
        placeholder="Что вы сделали лично? Какие технологии использовали? Что изменилось после внедрения?" /></label>
      <label className="dev-check"><input type="checkbox" checked={measured} onChange={e => setMeasured(e.target.checked)} /> Есть измеримый результат</label>
      {measured && (task ? <div className="dev-row" key={task}>
        <label>Показатель<select name="metric" required defaultValue={initial?.task === task ? initial.result?.metric : ""}>
          <option value="" disabled>Выберите показатель</option>
          {taskMetrics[task].map(key => <option key={key} value={key}>{metrics[key].label}</option>)}
        </select></label>
        <label>Значение, %<input type="number" name="percent" required min={0} max={100} step="any" defaultValue={initial?.task === task ? initial.result?.percent : undefined} /></label>
      </div> : <p className="dev-hint">Сначала выберите задачу проекта.</p>)}
    </section>
    <section>
      <h2>Материалы для проверки</h2>
      <p>Укажите, кто и что сделал. Подойдут публичный GitHub, PR, портфолио или отзыв. Прикладывайте только разрешённые к показу материалы без секретов и данных клиентов.</p>
      {links.map((link, index) => <div className="dev-url" key={index}>
        <Link2 aria-hidden="true" size={18} />
        <input aria-label={`Ссылка ${index + 1}`} required type="url" maxLength={1200} placeholder="https://" value={link}
          onChange={e => setLinks(links.map((item, i) => i === index ? e.target.value : item))} />
        {links.length > 1 && <button type="button" aria-label={`Удалить ссылку ${index + 1}`} onClick={() => {
          props.onDirty();
          setLinks(links.filter((_, i) => i !== index));
        }}><Trash2 size={18} /></button>}
      </div>)}
      {links.length < 5 && <button className="dev-link" type="button" onClick={() => setLinks([...links, ""])}><Plus size={18} /> Добавить ссылку ({links.length}/5)</button>}
      <p className="dev-hint"><BadgeCheck size={17} /> Ссылки увидит модератор. Убедитесь, что у вас есть право делиться материалами. Уберите данные клиентов и ключи доступа.</p>
    </section>
  </Editor>;
}
