import { describe, expect, it } from 'vitest';
import { analyze } from '@/core';
import { defaultAssumptions, type WizardSession } from '@/lib/client/diagnostic';
import { nextStep, directAnswer } from '@/lib/client/interview';
import { projectStep } from '@/lib/client/project-interview';
import { inputSchema, projectProfileSchema } from '@/lib/client/schemas';
import { EMPTY_DRAFT } from '@/shared/contracts';

const start: WizardSession = {
  draft: { ...EMPTY_DRAFT, process: 'Заявки' }, projectDraft: {}, projectEnabled: false,
  messages: [], mode: 'guided', assumptions: defaultAssumptions, report: null, simulation: null,
  missing: [], demo: false,
};

describe('Диагностика в чате', () => {
  it.each([['100', 'baseline'], ['1 000', 'automation'], ['2 000', 'ai']])('проходит до сравнения при объёме %s', (volume, expected) => {
    let current = start;
    for (const text of [volume, '10 мин', '600 ₽/ч', '150 000 ₽', 'Да', 'Да', 'Да', 'Да', 'Да']) {
      const answer = directAnswer(current, text);
      expect(answer).toBeDefined();
      current = { ...current, ...answer };
    }
    expect(nextStep(current).kind).toBe('review');
    const input = inputSchema.parse({ ...current.draft, ...current.assumptions });
    expect(analyze(input).recommendation).toBe(expected);
  });
  it('сохраняет нули, неизвестные и отрицательные ответы', () => {
    let current = start;
    for (const text of ['0', '0,5', '0', '0 ₽', 'Не знаю', 'Нет']) {
      current = { ...current, ...directAnswer(current, text) };
    }
    expect(current.draft).toMatchObject({ budget: 0, minutesPerItem: 0.5, readiness: { baselineMeasured: null, dataAvailable: false } });
    expect(nextStep(current)).toMatchObject({ key: 'integrationPossible' });
  });
  it('не записывает цену как объём', () => {
    expect(directAnswer(start, '600 ₽/ч')).toBeUndefined();
    expect(directAnswer(start, '1,5')).toBeUndefined();
  });
  it('собирает профиль студии и целевой KPI через варианты в чате', () => {
    let profile = start.projectDraft;
    const entries = ['Сельское хозяйство', 'Контроль качества', 'Доля обнаруженных дефектов 95%', 'Студия',
      'Да', 'Да', 'vision', 'cameras', '5', 'Без срока', '1', 'Да', 'Нет', 'Средняя'];
    for (const text of entries) {
      const next = projectStep(profile)?.answer(text);
      expect(next).toBeDefined();
      profile = next!;
    }
    expect(projectProfileSchema.parse(profile)).toMatchObject({ allowedFormats: ['studio'], target: { percent: 95 } });
  });
});
