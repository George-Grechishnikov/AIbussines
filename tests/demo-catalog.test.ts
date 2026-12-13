import { describe, expect, it } from 'vitest';
import { fixtures } from '../scripts/demo-catalog';
import { caseSchema, profileSchema } from '../src/shared/developer-schema';
import { industries, tasks } from '../src/shared/matching';
import { rankContractors } from '../src/core/matching';

describe('Демонстрационный каталог', () => {
  it('содержит 12 разных профилей, две студии, проверенные и бесплатные кейсы по всем отраслям', () => {
    expect(new Set(fixtures.map(item => item.owner)).size).toBe(12);
    expect(fixtures.filter(item => item.profile.format === 'studio')).toHaveLength(2);
    expect(fixtures.filter(item => item.cases.some(c => c.experience))).toHaveLength(8);
    for (const { profile, cases } of fixtures) {
      profileSchema.parse(profile);
      expect(cases.length).toBeGreaterThan(0);
      for (const item of cases) {
        caseSchema.parse(item.details);
        expect(profile.tasks).toContain(item.details.task);
        if (item.kpi) expect(item.experience).toBe(true);
      }
    }
    // В чат попадают максимум десять предложений по одной задаче.
    expect(fixtures.filter(item => item.profile.tasks.includes("requests")).length).toBeLessThanOrEqual(10);
    const examples = fixtures.flatMap(item => item.cases.map(c => c.details));
    expect(new Set(examples.map(c => c.task))).toEqual(new Set(Object.keys(tasks)));
    expect(new Set(examples.filter(c => c.task === 'requests').map(c => c.industry)))
      .toEqual(new Set(Object.keys(industries).filter(key => key !== 'other')));
  });

  it.each([
    ['realEstate', 'Ирина Волкова'],
    ['medicine', 'Линия ответа'],
    ['agriculture', 'Сортировка урожая'],
  ] as const)('находит подтверждённый кейс по заявкам в отрасли %s', (industry, expected) => {
    const candidates = fixtures.map(({ owner, profile, cases }) => ({
      id: owner, ...profile, completed: 0, successful: 0, onTime: 0,
      cases: cases.map(c => ({ ...c.details, verified: c.kpi, experienceVerified: c.experience })),
    }));
    const result = rankContractors({
      industry, task: 'requests', target: { metric: 'timeReduction', percent: 45 },
      requiredSkills: [], requiredIntegrations: [], requireIndustryExperience: true,
      requireSupport: false, allowedFormats: [], minTeamSize: 1, deadlineDays: null,
      dataComplexity: 'low', critical: false, sites: 1,
    }, 'automation', 150000, 40000, candidates, true);
    expect(result.matches[0]).toMatchObject({ name: 'Демо · ' + expected, verification: 'verified_relevant' });
  });
});
