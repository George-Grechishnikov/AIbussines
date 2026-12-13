import { describe, expect, it, vi } from 'vitest';
import { contractorEconomics } from '@/core/contractor-economics';
import { DEMO_INPUT } from '@/shared/contracts';
import type { Contractor, ContractorCase, ProjectProfile, Target } from '@/shared/matching';
import { findMatches } from '@/server/marketplace/passports';
import { marketplaceCandidates } from '@/server/marketplace/profiles';
import { POST } from '@/app/api/marketplace/chat-matches/route';
import { chatMarketplaceSchema } from '@/lib/client/schemas';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/server/marketplace/db', () => ({ database: () => ({ query }) }));
vi.mock('@/server/marketplace/profiles', () => ({ marketplaceCandidates: vi.fn() }));
vi.mock('@/server/account', () => ({ user: () => ({ id: 'tester' }), sameOrigin: () => true }));

const project: ProjectProfile = {
  industry: 'retail', task: 'requests', target: { metric: 'timeReduction', percent: 45 },
  requiredSkills: [], requiredIntegrations: [], requireIndustryExperience: false,
  requireSupport: false, allowedFormats: [], minTeamSize: 1, deadlineDays: null,
  dataComplexity: 'low', critical: false, sites: 1,
};

function evidence(percent: number, metric: Target['metric'] = 'timeReduction'): ContractorCase {
  return { industry: 'retail', task: 'requests', experienceVerified: true, verified: true, result: { metric, percent } };
}

function candidate(cases: ContractorCase[], setupPrice = 80000): Contractor & {summary: string} {
  return {
    id: crypto.randomUUID(), name: 'Студия', summary: 'Разработка систем автоматизации',
    format: 'studio', strategies: ['automation', 'ai'], tasks: ['requests'], skills: [],
    integrations: [], support: true, setupPrice, deliveryDays: 73, availablePeople: 4,
    completed: 0, onTime: 0, successful: 0, cases,
  };
}

describe('Экономика предложения исполнителя', () => {
  it('учитывает задержку запуска, цену и медиану проверенных KPI по той же задаче и отрасли', () => {
    const offer = candidate([evidence(60), evidence(40), evidence(95), { ...evidence(0), industry: 'medicine' },
      { ...evidence(5), task: 'documents' }, { ...evidence(0), verified: false }, { ...evidence(1), experienceVerified: false }]);
    const { economics, netYear } = contractorEconomics(DEMO_INPUT, project, 'automation', offer);
    // 60% от 100 тыс. ₽ с реализацией 80%, обслуживание 8 тыс. ₽. Запуск через 2,4 месяца.
    expect(economics.netMonthly).toBeCloseTo(40000);
    expect(economics.paybackMonths).toBeCloseTo(4.4);
    expect(economics.maxSetupPrice).toBeCloseTo(384000);
    expect(netYear).toBeCloseTo(304000);
    expect(economics.basis).toContain('60');
  });

  it('не приравнивает долю автоматизации к сокращению времени', () => {
    const target = { metric: 'automationRate', percent: 80 } as const;
    const offer = candidate([evidence(99, 'automationRate')]);
    const { economics } = contractorEconomics(DEMO_INPUT, { ...project, target }, 'automation', offer);
    expect(economics.netMonthly).toBe(32000);
    expect(economics.basis).toBeTruthy();
  });

  it('заменяет прогноз ошибок проверенным уровнем без двойной экономии', () => {
    const target = { metric: 'errorRate', percent: 4 } as const;
    const input = { ...DEMO_INPUT, effects: [{ kind: 'errors' as const, baseline: 0.1, automation: 0.08, ai: 0.03, unitValue: 100 }] };
    const offer = candidate([evidence(4, 'errorRate')]);
    const { economics } = contractorEconomics(input, { ...project, target }, 'automation', offer);
    expect(economics.netMonthly).toBeCloseTo(38000);
    expect(input.effects[0].automation).toBe(0.08);
  });

  it('считает километры от фактического пробега и сохраняет стоимость труда', () => {
    const target = { metric: 'mileageReduction', percent: 20 } as const;
    const input = { ...DEMO_INPUT, effects: [{ kind: 'distance' as const, baseline: 100, automation: 90, ai: 70, unitValue: 2 }] };
    const offer = candidate([{ ...evidence(20, 'mileageReduction'), task: 'routing' }]);
    offer.tasks = ['routing'];
    const { economics } = contractorEconomics(input, { ...project, task: 'routing', target }, 'automation', offer);
    expect(economics.netMonthly).toBeCloseTo(72000);
  });

  it('при запуске позже года не начисляет выгоду за первый год', () => {
    const offer = { ...candidate([]), deliveryDays: 400 };
    const { economics, netYear } = contractorEconomics(DEMO_INPUT, project, 'automation', offer);
    expect(economics.maxSetupPrice).toBe(0);
    expect(netYear).toBe(-80000);
    expect(economics.paybackMonths).toBeGreaterThan(12);
  });

  it('передаёт в чат индивидуальный расчёт и сохраняет видимость неокупаемого предложения', async () => {
    const positive = candidate([evidence(60)]);
    const negative = candidate([evidence(0)], 60000);
    vi.mocked(marketplaceCandidates).mockResolvedValue([positive, negative]);
    const response = await POST(new Request('http://localhost/api/marketplace/chat-matches', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: DEMO_INPUT, project }),
    }));
    expect(response.status).toBe(200);
    const { matches } = chatMarketplaceSchema.parse(await response.json());
    const first = matches.find(item => item.id === positive.id);
    const second = matches.find(item => item.id === negative.id);
    expect(first?.netYear).toBeCloseTo(304000);
    expect(first?.economics?.paybackMonths).toBeCloseTo(4.4);
    expect(second?.netYear).toBeCloseTo(-136800);
    expect(second?.economics).toMatchObject({ netMonthly: -8000, paybackMonths: null, maxSetupPrice: 0 });
  });

  it('для сохранённого паспорта проверяет окупаемость по KPI исполнителя до отсечения по цене', async () => {
    const offer = candidate([evidence(70)], 390000);
    const overBudget = candidate([evidence(95)], 400001);
    vi.mocked(marketplaceCandidates).mockResolvedValue([overBudget, offer]);
    query.mockResolvedValueOnce({ rows: [{
      analysis_input: { ...DEMO_INPUT, budget: 400000 }, project_profile: project,
      strategy: 'automation', net_monthly: 32000, rules_version: 'mvp-1',
    }] });
    const result = await findMatches('owner', crypto.randomUUID());
    // Модель даёт лишь 384 тыс. ₽ за 12 месяцев, кейс с KPI 70% — 460 800 ₽ за 9,6 месяца работы.
    expect(result.matches.map(match => match.id)).toEqual([offer.id]);
    expect(result.matches[0].netYear).toBeCloseTo(70800);
    expect(result.matches[0].economics?.maxSetupPrice).toBeCloseTo(460800);
  });
});
