import { z } from 'zod';

export const sourceLabels = {
  reported: 'Со слов предпринимателя',
  approximate: 'Приблизительная оценка',
  calculated: 'Расчёт из ответов',
  crm: 'Из CRM, со слов пользователя',
  document: 'Из документа, со слов пользователя',
  demo: 'Демонстрационное значение',
  simulated: 'Сценарий Росы',
};
export const factKeys = ['monthlyVolume', 'minutesPerItem', 'hourlyCost', 'budget'] as const;
export type FactKey = typeof factKeys[number];
const source = z.enum(Object.keys(sourceLabels) as (keyof typeof sourceLabels)[]);
export const sourcesSchema = z.partialRecord(z.enum(factKeys), source);
export type Sources = z.infer<typeof sourcesSchema>;
