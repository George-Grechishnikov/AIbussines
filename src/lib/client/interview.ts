import type { Draft, Readiness } from '@/shared/contracts';
import { DIAGNOSTIC_FIELDS } from '@/shared/diagnostic-fields';
import { factFields, integer, readinessFields, type WizardSession } from './diagnostic';

const suggestions = {
  monthlyVolume: [100, 500, 1000, 2000],
  minutesPerItem: [5, 10, 15, 30],
  hourlyCost: [500, 600, 1000, 1500],
  budget: [0, 50000, 150000, 300000],
};

export function nextStep({ draft, skipped = [] }: Pick<WizardSession, 'draft' | 'skipped'>) {
  if (!draft.process) return { kind: 'process', question: DIAGNOSTIC_FIELDS.process.question, choices: [] } as const;
  const fact = factFields.find(field => draft[field.key] === null);
  if (fact) {
    const unit = { monthlyVolume: '', minutesPerItem: ' мин', hourlyCost: ' ₽/ч', budget: ' ₽' }[fact.key];
    const choices = suggestions[fact.key].map(n => integer.format(n) + unit);
    return { kind: 'number', fact, question: fact.question, choices } as const;
  }
  const field = readinessFields.find(({ key }) => draft.readiness[key] === null && !skipped.includes(key));
  if (field) return {
    kind: 'readiness', key: field.key, question: DIAGNOSTIC_FIELDS[`readiness.${field.key}`].question,
    choices: ['Да', 'Нет', 'Не знаю'],
  } as const;
  return { kind: 'review', question: 'Проверьте показатели и подтвердите расчёт. Прогнозные допущения можно изменить.', choices: [] } as const;
}

export function directAnswer(session: WizardSession, text: string) {
  text = text.trim().replace(/[.!?]+$/, '');
  const step = nextStep(session);
  const draft: Draft = { ...session.draft };
  const skipped = session.skipped ?? [];
  if (step.kind === 'number') {
    // Явная самопоправка в пределах ответа на один числовой вопрос.
    const corrected = text.split(/[, …]+хотя нет[, ]+/i).at(-1)!.trim();
    const normalized = corrected.replace(/^полторы тысячи(?= |$)/i, '1500').replace(/^тысяча(?= |$)/i, '1000').toLowerCase().replace(/(\d)[\s\u00a0](?=\d{3}(?:\D|$))/g, '$1').replace(',', '.');
    const match = /^(\d+(?:\.\d+)?)\s*(.*)$/.exec(normalized);
    if (!match) return;
    const units = {
      monthlyVolume: /^(?:таблиц[ыау]?|таблички|табличек|заяв(?:ок|ки)|операци[йи]|проверок|проверки|прогноз(?:ов|а)?|маршрут(?:ов|а)?|документ(?:ов|а)?|обращений|обращения|шт\.?)?$/,
      minutesPerItem: /^(?:мин\.?|минут[ыа]?)?$/,
      hourlyCost: /^(?:₽|руб\.?|рублей)?(?:\s*(?:\/ч|в час))?$/,
      budget: /^(?:₽|руб\.?|рублей)?$/,
    };
    if (!units[step.fact.key].test(match[2])) return;
    const value = Number(match[1]);
    if (value > step.fact.max || (step.fact.step === 1 && !Number.isInteger(value))) return;
    draft[step.fact.key] = value;
    return { draft, skipped };
  }
  if (step.kind === 'readiness') {
    const answers: Record<string, boolean | null> = { да: true, нет: false, 'не знаю': null, неизвестно: null };
    const value = answers[text.trim().toLowerCase()];
    if (typeof value !== 'boolean' && value !== null) return;
    draft.readiness = { ...draft.readiness, [step.key]: value };
    return { draft, skipped: value === null ? [...skipped, step.key] : skipped };
  }
}

export function reviewText(draft: Draft) {
  const facts = factFields.map(({ label, key, unit }) => `${label} — ${draft[key]?.toLocaleString('ru-RU')} ${unit}`);
  const status = (value: Readiness[keyof Readiness]) => value === null ? 'неизвестно' : value ? 'да' : 'нет';
  const readiness = readinessFields.map(({ key, label }) => `${label} — ${status(draft.readiness[key])}`);
  return [draft.process, ...facts, '', ...readiness].join('\n');
}
