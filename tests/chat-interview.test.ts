import { fromDescription, localReply } from '@/lib/client/brief';
import { questionPlan, followUp } from '@/lib/client/dialogue';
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

it('учитывает явную голосовую поправку и не угадывает неоднозначный объём', () => {
  expect(directAnswer(start, 'Тысяча заявок… хотя нет, полторы тысячи.')?.draft.monthlyVolume).toBe(1500);
  expect(directAnswer(start, '1000 или 1500')).toBeUndefined();
  expect(directAnswer(start, '1000, хотя нет, 0')?.draft.monthlyVolume).toBe(0);
});

describe('Контекст разговора', () => {
  const opening = { ...start, messages: [{ role: 'user' as const, content: 'В клинике теряются заявки' }] };
  const details = { ...start, messages: [...opening.messages, { role: 'assistant' as const, content: 'Когда?' },
    { role: 'user' as const, content: 'Когда администратор отвечает на звонок.' }] };

  it('сначала уточняет проблему, если клиент ещё не назвал объём', () => {
    expect(questionPlan(opening).discovery).toBe(true);
    expect(questionPlan(details).discovery).toBe(false);
    expect(questionPlan({ ...opening, draft: { ...start.draft, monthlyVolume: 100 } }).discovery).toBe(false);
  });

  it('различает общий поток и потерянные обращения', () => {
    const plan = questionPlan(details);
    expect(plan.accepts('Сколько заявок поступает за месяц?')).toBe(true);
    expect(plan.accepts('Сколько заявок вы пропускаете за месяц?')).toBe(false);
    expect(plan.accepts('Сколько звонков в месяц?')).toBe(false);
    expect(plan.accepts('Сколько заявок в неделю?')).toBe(false);
    const time = questionPlan({ ...details, draft: { ...start.draft, monthlyVolume: 500 } });
    expect(time.accepts('Сколько минут уходит на пропуск заявки?')).toBe(false);
    expect(time.accepts('Сколько минут занимает обработка одной заявки?')).toBe(true);
  });

  it('объясняет, зачем спрашивает, и не записывает вопрос в показатели', async () => {
    const session = { ...details, messages: [...details.messages, { role: 'user' as const, content: 'Зачем вам это?' }] };
    const plan = await followUp(session, new AbortController().signal);
    expect(plan.reply).toContain('экономия');
    expect(session.draft.monthlyVolume).toBeNull();
  });
});

it('сохраняет предмет работы из сообщения при ошибочной классификации заявок', () => {
  const session: WizardSession = { ...start, draft: EMPTY_DRAFT, projectDraft: { task: 'requests' } };
  const text = 'Короче мы вручную пилим таблички эксель однотипные которые давно можно было бы заменить но мы не знаем как';
  const chat = { ...session, ...fromDescription(session, text, { ...EMPTY_DRAFT, process: 'Обработка заявок' }) };
  expect(chat.projectDraft.task).toBe('documents');
  expect(chat.draft.process).toContain('Excel');
  expect(questionPlan(chat).fallback).toContain('таблиц');
  const next = { ...chat, ...localReply(chat, 'Автоматизировать заполнение таблиц') };
  expect(questionPlan(next).goal).toContain('таблиц');
  const timed = { ...next, ...localReply(next, '30 таблиц') };
  expect(timed.draft.monthlyVolume).toBe(30);
  expect(questionPlan(timed).goal).toContain('одну таблицу');
});
