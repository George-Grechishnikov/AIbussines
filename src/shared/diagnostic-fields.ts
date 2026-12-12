import type { Draft, Readiness } from "./contracts";

export type DraftFieldPath = Exclude<keyof Draft, "readiness"> | `readiness.${keyof Readiness}`;
type FieldDescription = { label: string; question: string; kind: "text" | "number" | "readiness"; unit: string };

/** Shared presentation text for the editable card and the server questionnaire. */
export const DIAGNOSTIC_FIELDS = {
  process: { label: "Бизнес-процесс", question: "Какой один бизнес-процесс вы хотите улучшить?", kind: "text", unit: "" },
  monthlyVolume: { label: "Количество операций в месяц", question: "Сколько операций выполняется за месяц?", kind: "number", unit: "операций/мес." },
  minutesPerItem: { label: "Время одной операции", question: "Сколько минут занимает одна операция сейчас?", kind: "number", unit: "мин." },
  hourlyCost: { label: "Стоимость часа сотрудника", question: "Сколько стоит час работы сотрудника в рублях? Нужна стоимость часа, а не месячный оклад.", kind: "number", unit: "₽/час" },
  budget: { label: "Бюджет внедрения", question: "Какой бюджет внедрения в рублях вы готовы рассмотреть?", kind: "number", unit: "₽" },
  "readiness.baselineMeasured": { label: "Текущие показатели измерены", question: "Измерены ли текущие объём операций и время выполнения?", kind: "readiness", unit: "" },
  "readiness.dataAvailable": { label: "Цифровые данные доступны", question: "Есть ли доступные цифровые данные и примеры операций?", kind: "readiness", unit: "" },
  "readiness.integrationPossible": { label: "Интеграция возможна", question: "Возможна ли интеграция с вашей текущей системой?", kind: "readiness", unit: "" },
  "readiness.processOwner": { label: "Ответственный назначен", question: "Назначен ли ответственный за этот процесс?", kind: "readiness", unit: "" },
  "readiness.dataAccessAllowed": { label: "Использование данных разрешено", question: "Разрешено ли использование этих данных для выбранного решения?", kind: "readiness", unit: "" },
} as const satisfies Record<DraftFieldPath, FieldDescription>;

export const DIAGNOSTIC_QUESTIONS = Object.fromEntries(
  Object.entries(DIAGNOSTIC_FIELDS).map(([key, field]) => [key, field.question]),
) as Record<DraftFieldPath, string>;

export const READINESS_OPTIONS = [
  { label: "Неизвестно", value: null }, { label: "Да", value: true }, { label: "Нет", value: false },
] as const;

/** Accepts both chat missing paths and the short readiness keys returned by Core. */
export function getDiagnosticFieldLabel(path: string): string {
  const key = Object.hasOwn(DIAGNOSTIC_FIELDS, path) ? path : `readiness.${path}`;
  return Object.hasOwn(DIAGNOSTIC_FIELDS, key) ? DIAGNOSTIC_FIELDS[key as DraftFieldPath].label : path;
}
