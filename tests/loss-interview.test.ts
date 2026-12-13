import { expect, it } from 'vitest';
import { EMPTY_DRAFT } from '@/shared/contracts';
import { defaultAssumptions, sessionSchema, type WizardSession } from '@/lib/client/diagnostic';
import { lossAnswer, lossBreakdown, lossStep, suggestedKinds } from '@/lib/client/loss-interview';

const start: WizardSession = {
  draft: EMPTY_DRAFT, messages: [], mode: null, assumptions: defaultAssumptions,
  projectDraft: { industry: 'medicine', task: 'requests' }, projectEnabled: false,
  report: null, simulation: null, missing: [], demo: false, lossDraft: {},
};

it('отличает потерянные продажи от конверсии и восстанавливает ответы после перезагрузки', () => {
  expect(suggestedKinds(start)[0]).toBe('lostSales');
  let session = start;
  for (const answer of ['Возврат потерянных продаж', '10%', '8', '5', '100 ₽']) {
    session = sessionSchema.parse(lossAnswer(session, answer));
  }
  expect(session.effects).toEqual([{ kind: 'lostSales', baseline: 0.1, automation: 0.08, ai: 0.05, unitValue: 100 }]);
  expect(lossBreakdown(1000, session.effects).replace(/\s/g, '')).toContain('10000₽');
  expect(lossStep(session)).toBeUndefined();
});

it('принимает километры, сохраняет ноль и позволяет поправить ответ', () => {
  const route = { ...start, projectDraft: { industry: 'logistics', task: 'routing' } } as const;
  const step = lossAnswer(route, 'Сокращение пробега')!;
  expect(lossAnswer(step, '20%')).toBeUndefined();
  const next = lossAnswer(step, '124,5 км')!;
  expect(next.lossDraft?.baseline).toBe(124.5);
  const corrected = lossAnswer(lossAnswer(next, 'Назад')!, '0')!;
  expect(corrected.lossDraft?.baseline).toBe(0);
  expect(lossAnswer(corrected, 'Не знаю')?.effects).toBeUndefined();
});

it('не принимает невозможные доли и не превращает прогноз в факт', () => {
  const session = lossAnswer(start, 'Рост конверсии')!;
  expect(lossAnswer(session, '101%')).toBeUndefined();
  expect(lossAnswer(session, '-1')).toBeUndefined();
  expect(lossAnswer(session, '0,5%')?.lossDraft?.baseline).toBe(0.005);
  expect(lossAnswer(session, '0,5%')?.effects).toBeUndefined();
});

it('предлагает сокращение пробега только после расчёта и ждёт выбора предпринимателя', async () => {
  const { projectStep } = await import('@/lib/client/project-interview');
  const { analyze } = await import('@/core');
  const { DEMO_INPUT } = await import('@/shared/contracts');
  const input = { ...DEMO_INPUT, effects: [{ kind: 'distance' as const, baseline: 100, automation: 80, ai: 80, unitValue: 5 }] };
  const question = projectStep({ task: 'routing', industry: 'logistics' }, { input, result: analyze(input) });
  expect(question?.suggestion).toBe('Сокращение пробега 20%');
  expect(question?.answer(question.suggestion!)?.target).toEqual({ metric: 'mileageReduction', percent: 20 });
});

it('сохраняет гипотезу, а после исправления использует введённый прогноз', () => {
  let session = start;
  for (const answer of ['Возврат потерянных продаж', '10%', 'не знаю', 'Назад', '9%', 'Не знаю, рассчитай сценарии', '500']) {
    session = sessionSchema.parse(lossAnswer(session, answer));
  }
  expect(session.effects?.[0].estimated).toEqual(['ai']);
  expect(session.effects?.[0].automation).toBe(0.09);
  expect(session.effects?.[0].ai).toBeCloseTo(0.07);
});
