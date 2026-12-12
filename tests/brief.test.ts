import { companyFrom, companyQuestion, nameAnswer, routeMessage, startChoices } from '@/lib/client/consultation';
import { reviewReady } from '@/lib/client/brief';
import { describe, expect, it } from 'vitest';
import { EMPTY_DRAFT } from '@/shared/contracts';
import { defaultAssumptions, type WizardSession } from '@/lib/client/diagnostic';
import { asksGoal, fromDescription, history, localReply, promptFor, skip, statedFacts } from '@/lib/client/brief';
import { nextStep } from '@/lib/client/interview';

const start: WizardSession = {
  draft: EMPTY_DRAFT, messages: [], mode: null, assumptions: defaultAssumptions,
  projectDraft: {}, projectEnabled: false, report: null, simulation: null, missing: [], demo: false,
};

describe('Единый диалог Росы', () => {
  it('предлагает беседу и тест один раз', () => {
    const messages = history(start);
    expect(messages[0].content).toMatch(/Роса.*компании.*вопросам/);
    expect(history({ ...start, messages })).toHaveLength(1);
  });

  it('извлекает показатели отеля и пропускает заполненные вопросы', () => {
    const description = 'У нас отель. Вручную обрабатываем заявки на бронирование. 3 000 заявок в месяц, 6 минут на заявку, 400 руб/час, бюджет 250 тысяч.';
    let current: WizardSession = { ...start, ...fromDescription(start, description) };
    expect(current.draft).toMatchObject({monthlyVolume:3000, minutesPerItem:6, hourlyCost:400, budget:250000});
    expect(asksGoal(current)).toBe(true);
    current = { ...current, ...localReply(current, 'Сократить время до 3 минут') };
    expect(current.draft.minutesPerItem).toBe(6);
    expect(current.objective).toContain('3 минут');
    expect(promptFor(current)).toContain('Измерены');
    for (const answer of ['Да', 'Есть', 'Не знаю', 'Да', 'Нет']) current = { ...current, ...localReply(current, answer) };
    expect(nextStep(current).kind).toBe('review');
    expect(current.draft.readiness).toMatchObject({integrationPossible:null, dataAccessAllowed:false});
  });

  it('различает компанию, процесс и цель', () => {
    const first = { ...start, ...fromDescription(start, 'У нас отель на 80 номеров.', { ...EMPTY_DRAFT, monthlyVolume: 80 }) };
    expect(first.draft.monthlyVolume).toBeNull();
    expect(promptFor(first)).toContain('процесс');
    const second = { ...first, ...fromDescription(first, 'Вручную проверяем заявки. Хотим уменьшить число ошибок.') };
    expect(second.context).toContain('отель');
    expect(second.context).toContain('Вручную');
    expect(second.objective).toContain('ошибок');
    expect(asksGoal(second)).toBe(false);
  });

  it('поддерживает пропуск цели, исправления и нулевой бюджет', () => {
    let current: WizardSession = { ...start, ...fromDescription(start, 'Проверяем счета') };
    for (const answer of [skip, '1 500', '2,5', '400 ₽/ч', '250 тыс.', 'Бюджет 0 рублей']) {
      current = { ...current, ...localReply(current, answer) };
    }
    expect(current.draft).toMatchObject({monthlyVolume:1500, minutesPerItem:2.5, hourlyCost:400, budget:0});
    expect(statedFacts('Теряем 50 заявок в месяц. Хотим сократить время до 5 минут.')).toEqual({});
  });
});

describe('Знакомство и переход к консультации', () => {
  it('отличает выбор знакомства от ответа о готовности', () => {
    for (const text of ['Да', startChoices[0], 'Давайте познакомимся']) expect(routeMessage(start, text)).toBe('meet');
    for (const text of ['Нет', startChoices[1], 'Пропустить знакомство']) expect(routeMessage(start, text)).toBe('skip');
    expect(routeMessage(start, 'Как устроен анализ?')).toBe('answer');
    expect(routeMessage({ ...start, draft: { ...EMPTY_DRAFT, process: 'Счета' } }, 'Нет')).toBeUndefined();
  });

  it('отличает название от описания деятельности', () => {
    expect(companyFrom('Наша компания занимается перевозками')).toBeUndefined();
    expect(companyFrom('У нас отель «Северный берег» в Краснодаре.')).toBe('Северный берег');
    expect(companyFrom('Моя компания называется Лесной дом.')).toBe('Лесной дом');
    expect(companyFrom('Компания Маяк обрабатывает заявки')).toBe('Маяк');
    expect(nameAnswer('Зачем это нужно?')).toBeUndefined();
    expect(nameAnswer('Не знаю')).toBeUndefined();
  });

  it('спрашивает название только в конце, после чего вопросы идут к модели', () => {
    let current: WizardSession = { ...start, introduction: 'skip', skipObjective: true, draft: { ...EMPTY_DRAFT, process: 'Счета' } };
    for (const value of ['100', '4', '550', '80000', 'Да', 'Нет', 'Не знаю', 'Да', 'Да']) {
      expect(promptFor(current)).not.toBe(companyQuestion);
      current = { ...current, ...localReply(current, value) };
    }
    expect(promptFor(current)).toBe(companyQuestion);
    expect(reviewReady(current)).toBe(false);
    expect(routeMessage(current, 'Зачем нужно название?')).toBe('answer');
    const named = { ...current, ...localReply(current, 'Маяк') };
    expect(named.companyName).toBe('Маяк');
    expect(reviewReady(named)).toBe(true);
    expect(routeMessage(named, 'Объясни расчёт')).toBe('answer');
    expect(promptFor({ ...current, companyName: 'Волна' })).not.toBe(companyQuestion);
  });
});

it('сохраняет оба показателя при обратном порядке слов и принимает поправку', () => {
  const session = { ...start, ...fromDescription(start, 'Обрабатываем заявки. Хотим быстрее отвечать пациентам.') };
  expect(asksGoal(session)).toBe(false);
  const updated = { ...session, ...localReply(session, 'В месяц 1 000 заявок, на каждую 10 минут') };
  expect(updated.draft).toMatchObject({ monthlyVolume: 1000, minutesPerItem: 10 });
  expect(localReply(updated, 'Исправь, у нас 2000 заявок в месяц')?.draft)
    .toMatchObject({ monthlyVolume: 2000, minutesPerItem: 10 });
});

it('не подменяет объём входящих заявок потерянными даже при ошибке модели', () => {
  const draft = { ...EMPTY_DRAFT, process: 'Приём заявок', monthlyVolume: 70 };
  expect(fromDescription(start, 'Теряем 70 заявок в месяц', draft).draft.monthlyVolume).toBeNull();
});
