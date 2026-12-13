import { it, expect } from 'vitest';
import { DEMO_INPUT, EMPTY_DRAFT } from '@/shared/contracts';
import { analyze } from '@/core';
import { dataQuality } from '@/core/data-quality';
import { indirectAnswer, indirectHint, updateSources } from '@/lib/client/indirect';
import { defaultAssumptions, sessionSchema, type WizardSession } from '@/lib/client/diagnostic';

const start: WizardSession = {
  draft: EMPTY_DRAFT, messages: [], mode: null, assumptions: defaultAssumptions,
  projectDraft: {}, projectEnabled: false, report: null, simulation: null, missing: [], demo: false,
};

it.each([
  ['monthlyVolume', '50 заявок', '20 дней', 1000],
  ['minutesPerItem', '2 часа', '12', 10],
  ['hourlyCost', '96 тысяч', '160 часов', 600],
  ['budget', '50 000 ₽', '3 месяца', 150000],
] as const)('восстанавливает %s и сбрасывает источник при редактировании', (key, first, second, value) => {
  const partial = sessionSchema.parse(indirectAnswer({ ...start, indirect: { key } }, first)?.session);
  expect(indirectAnswer(partial, '0')).toBeUndefined();
  const next = sessionSchema.parse(indirectAnswer(partial, second)?.session);
  expect(next.draft[key]).toBe(value);
  expect(next.sources?.[key]).toBe('calculated');
  const corrected = updateSources(next, { ...next, draft: { ...next.draft, [key]: value + 1 } });
  expect(corrected.sources?.[key]).toBe('reported');
  expect(corrected.formulas?.[key]).toBeUndefined();
});

it('не принимает дневной поток за месячный, а зарплату за часовую ставку', () => {
  expect(indirectHint('monthlyVolume', '50 заявок в день')?.first).toBe(50);
  expect(indirectHint('hourlyCost', 'Зарплата 96 тысяч в месяц')?.first).toBe(96000);
  expect(indirectHint('hourlyCost', '600')).toBeUndefined();
});

it('показывает зависимость выбора от бюджета, не выдавая самоотчёт за проверку', () => {
  const input = { ...DEMO_INPUT, budget: 60000, sources: { hourlyCost: 'crm' as const } };
  const quality = dataQuality(input, analyze(input));
  expect(quality.sensitivity).toContain('бюджет');
  expect(quality.summary).toContain('со слов пользователя — 1');
});
