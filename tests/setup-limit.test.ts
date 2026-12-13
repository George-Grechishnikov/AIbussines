import { expect, it } from 'vitest';
import { setupLimit, breakEvenText } from '@/core/break-even';
import { analyze } from '@/core';
import { DEMO_INPUT } from '@/shared/contracts';
import { createPassport } from '@/server/passport';

it('отличает предел годовой экономии от ограничения бюджета', () => {
  expect(setupLimit(DEMO_INPUT, 'automation')).toEqual({ maxSetupPrice: 384000, affordable: 150000 });
  expect(setupLimit(DEMO_INPUT, 'ai')).toEqual({ maxSetupPrice: 396000, affordable: 150000 });
  expect(setupLimit({ ...DEMO_INPUT, budget: 0 }, 'ai').affordable).toBe(0);
});

it('на предельной цене чистый эффект равен нулю без повторного списания внедрения', () => {
  const input = {
    ...DEMO_INPUT, budget: 500000,
    effects: [{ kind: 'distance' as const, baseline: 20, automation: 15, ai: 21, unitValue: 5 }],
  };
  const limit = setupLimit(input, 'automation');
  expect(limit).toEqual({ maxSetupPrice: 684000, affordable: 500000 });
  expect(setupLimit(input, 'ai').maxSetupPrice).toBe(336000);
  const atLimit = { ...input, automation: { ...input.automation, setupCost: limit.maxSetupPrice } };
  expect(analyze(atLimit).variants[1].base.netYear).toBe(0);
});

it('исключает платное внедрение при отрицательном или нулевом потоке', () => {
  for (const monthlyVolume of [0, 200]) {
    const input = { ...DEMO_INPUT, monthlyVolume };
    expect(setupLimit(input, 'automation')).toEqual({ maxSetupPrice: 0, affordable: 0 });
    expect(breakEvenText(input, 'automation')).toContain('не позволяет окупить платное внедрение');
  }
});

it('включает обе границы в паспорт выбранного решения', () => {
  const target = createPassport(DEMO_INPUT).passport?.kpis.find(kpi => kpi.name.includes('Порог окупаемости'))?.target;
  expect(target?.replace(/\s/g, '')).toContain('384000₽');
  expect(target?.replace(/\s/g, '')).toContain('150000₽');
});
