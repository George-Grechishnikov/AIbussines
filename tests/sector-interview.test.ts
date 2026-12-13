import { describe, expect, it } from 'vitest';
import { promptFor } from '@/lib/client/brief';
import { defaultAssumptions, type WizardSession } from '@/lib/client/diagnostic';
import { EMPTY_DRAFT } from '@/shared/contracts';
import { industries, tasks, type Industry, type Task } from '@/shared/matching';

const sectors = Object.keys(industries) as Industry[];
const operations = Object.keys(tasks) as Task[];

function start(industry: Industry, task: Task): WizardSession {
  return {
    companyName: 'Маяк', context: 'Компания Маяк', projectDraft: { industry, task },
    draft: EMPTY_DRAFT, messages: [], mode: null, assumptions: defaultAssumptions,
    projectEnabled: false, report: null, simulation: null, missing: [], demo: false,
  };
}

describe('Отраслевые вопросы диагностики', () => {
  it.each(operations)('учитывает отрасль при одной и той же задаче %s', task => {
    const questions = sectors.map(industry => promptFor(start(industry, task)));
    expect(new Set(questions).size).toBe(sectors.length);
  });

  it.each(sectors)('различает задачи внутри отрасли %s', industry => {
    const questions = operations.map(task => promptFor(start(industry, task)));
    expect(new Set(questions).size).toBe(operations.length);
  });

  it.each(sectors)('пропускает известную цель и объём для отрасли %s', industry => {
    for (const task of operations) {
      const question = promptFor({
        ...start(industry, task),
        objective: 'Сократить время работы',
        draft: { ...EMPTY_DRAFT, process: tasks[task], monthlyVolume: 1000 },
      });
      expect(question, task).toMatch(/минут/i);
    }
  });
});
