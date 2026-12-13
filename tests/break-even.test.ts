import { expect, it } from 'vitest';
import { analyze } from '@/core';
import { breakEven } from '@/core/break-even';
import { DEMO_INPUT } from '@/shared/contracts';
import { projectStep } from '@/lib/client/project-interview';

it('покрывает годовые расходы в точке безубыточности, но не обещает прибыль', () => {
  const input = DEMO_INPUT;
  expect(breakEven(input, 'automation').timePercent).toBe(16.25);
  expect(breakEven(input, 'ai').timePercent).toBe(31.25);
  const target = projectStep({ industry: 'medicine', task: 'requests' }, { input, result: analyze(input) });
  expect(target?.answer(target.threshold!)?.target).toEqual({ metric: 'timeReduction', percent: 16.25 });
  const result = analyze({ ...input, automation: { ...input.automation, timeReduction: 0.1625 } });
  expect(result.variants[1].base.netYear).toBe(0);
  expect(result.variants[1].eligible).toBe(false);
});

it('округляет продажи вверх и учитывает физический предел', () => {
  const effect = { kind: 'lostSales' as const, baseline: 0.2, automation: 0.1, ai: 0.08, unitValue: 650 };
  const input = { ...DEMO_INPUT, monthlyVolume: 100, effects: [effect] };
  expect(breakEven(input, 'automation').targets[0]).toMatchObject({ required: 9000, units: 14 });
  expect(breakEven(input, 'ai').targets[0].units).toBeNull();
  expect(breakEven({ ...input, effects: [{ ...effect, unitValue: 0 }] }, 'automation').targets[0].units).toBeNull();
});

it('различает нулевые расходы и недостижимый порог', () => {
  const input = { ...DEMO_INPUT, monthlyVolume: 0 };
  expect(breakEven(input, 'ai').timePercent).toBeNull();
  expect(breakEven({ ...input, ai: { ...input.ai, setupCost: 0, monthlyCost: 0 } }, 'ai').timePercent).toBe(0);
});

it('варьирует только неизвестный отраслевой прогноз', () => {
  const input = { ...DEMO_INPUT, hourlyCost: 0, effects: [{ kind: 'errors' as const, baseline: 0.1,
    automation: 0.07, ai: 0.06, unitValue: 100, estimated: ['automation' as const] }] };
  const [, automation, ai] = analyze(input).variants;
  expect(automation.conservative.grossMonthly).toBeCloseTo(1000);
  expect(automation.base.grossMonthly).toBeCloseTo(3000);
  expect(automation.optimistic.grossMonthly).toBeCloseTo(5000);
  expect(ai.conservative.grossMonthly).toBeCloseTo(4000);
  expect(ai.optimistic.grossMonthly).toBeCloseTo(4000);
});
