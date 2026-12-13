import { effectPerItem } from '@/core/economics';
import { z } from 'zod';
import { effectLabels, validEffects, type Effect } from '@/shared/effects';
import type { Industry, Task } from '@/shared/matching';
import type { WizardSession } from './diagnostic';

type Kind = Effect['kind'];
const kinds = Object.keys(effectLabels) as Kind[];
const kindSchema = z.enum(kinds);
export const lossDraftSchema = z.object({
  kind: kindSchema.optional(),
  baseline: z.number().nonnegative().optional(),
  automation: z.number().nonnegative().optional(),
  ai: z.number().nonnegative().optional(),
});

const sector: Record<Industry, { sale: string; risk: Kind }> = {
  medicine: { sale: 'состоявшийся приём', risk: 'lostSales' },
  agriculture: { sale: 'поставка', risk: 'defects' },
  manufacturing: { sale: 'выполненный заказ', risk: 'downtime' },
  logistics: { sale: 'оплаченная перевозка', risk: 'distance' },
  retail: { sale: 'покупка', risk: 'waste' },
  ecommerce: { sale: 'выкупленный заказ', risk: 'conversion' },
  construction: { sale: 'заключённый договор', risk: 'downtime' },
  finance: { sale: 'оплаченная услуга', risk: 'errors' },
  education: { sale: 'оплаченное обучение', risk: 'conversion' },
  hospitality: { sale: 'оплаченный заказ', risk: 'waste' },
  realEstate: { sale: 'закрытая сделка', risk: 'conversion' },
  other: { sale: 'продажа', risk: 'errors' },
};

const priorities: Record<Task, Kind[]> = {
  requests: ['lostSales', 'conversion', 'errors'],
  documents: ['errors', 'downtime'],
  inspection: ['defects', 'errors', 'waste', 'downtime'],
  forecasting: ['waste', 'errors', 'downtime'],
  routing: ['distance', 'downtime', 'errors'],
};

const cues: [RegExp, Kind][] = [
  [/пробег|километр/i, 'distance'], [/просто[йяеи]|остановк/i, 'downtime'],
  [/списан|портит|утилиз/i, 'waste'], [/брак|дефект/i, 'defects'],
  [/ошиб|передел/i, 'errors'], [/конверси/i, 'conversion'], [/теря|потер|пропуск/i, 'lostSales'],
];

export function suggestedKinds(s: WizardSession): Kind[] {
  const { industry, task } = s.projectDraft;
  const risk = sector[industry ?? 'other'].risk;
  const options = task ? priorities[task] : kinds;
  const story = [s.objective, s.draft.process, s.context].filter(Boolean).join(' ');
  const explicit = cues.find(([pattern, kind]) => options.includes(kind) && pattern.test(story));
  const first = explicit?.[1] ?? (options.includes(risk) ? risk : options[0]);
  return [first, ...options.filter(kind => kind !== first)];
}

const units: Record<Kind, [string, string]> = {
  lostSales: ['Доля всех обращений, где из-за сбоя сорвалась продажа, %', 'Упущенная маржа одной продажи'],
  conversion: ['Доля обращений, завершившихся продажей, %', 'Маржа одной дополнительной продажи'],
  defects: ['Доля проверок, после которых пропустили брак, %', 'Средний ущерб от одного пропущенного дефекта'],
  errors: ['Доля операций с ошибкой, %', 'Средняя стоимость последствий одной ошибочной операции'],
  waste: ['Доля операций со списаниями, %', 'Средняя сумма списания в таком случае'],
  downtime: ['Средний простой на одну операцию, ч', 'Стоимость часа простоя'],
  distance: ['Средний пробег на один маршрут, км', 'Переменные расходы на один километр'],
};

function unit(kind: Kind) {
  return kind === 'distance' ? 'км' : kind === 'downtime' ? 'ч' : '%';
}

const skip = 'Без доп. эффекта';
const back = 'Назад';
const fields = ['baseline', 'automation', 'ai', 'unitValue'] as const;

export function lossStep(s: WizardSession) {
  const draft = s.lossDraft;
  if (!draft) return;
  const kind = draft.kind;
  if (!kind) {
    const options = suggestedKinds(s);
    return {
      question: 'Что сильнее всего влияет на деньги помимо времени сотрудников? Предлагаю начать с показателя «' + effectLabels[options[0]] + '». Выберите один источник эффекта, чтобы не считать одни потери дважды.',
      choices: [...options.map(k => effectLabels[k]), skip],
    };
  }
  const [metric, cost] = units[kind];
  const sale = sector[s.projectDraft.industry ?? 'other'].sale;
  const detail = kind === 'conversion' || kind === 'lostSales' ? ' Результат сделки — ' + sale + '.' : '';
  const choices = [back, skip];
  if (draft.baseline === undefined) return { question: metric + '.' + detail + ' Какое значение у вас сейчас?', choices };
  if (draft.automation === undefined) return { question: metric + '. Какое значение ожидаете после обычной автоматизации? Укажите итоговый уровень, без вычитания текущего.', choices };
  if (draft.ai === undefined) return { question: metric + '. Какое значение ожидаете при внедрении ИИ?', choices };
  return { question: cost + '. Сколько это в рублях без уже учтённого труда сотрудников?', choices };
}

export function lossAnswer(s: WizardSession, text: string): WizardSession | undefined {
  const draft = s.lossDraft;
  if (!draft) return;
  if ([skip, 'не знаю', 'пропустить'].includes(text) || /^не знаю[.!]?$/i.test(text)) {
    return { ...s, lossDraft: undefined, effects: undefined };
  }
  if (!draft.kind) {
    const kind = suggestedKinds(s).find(k => effectLabels[k].toLowerCase() === text.toLowerCase());
    return kind ? { ...s, lossDraft: { kind } } : undefined;
  }
  const key = fields.find(f => f === 'unitValue' || draft[f] === undefined)!;
  if (text === back) {
    const previous = fields[fields.indexOf(key) - 1];
    if (!previous) return { ...s, lossDraft: {} };
    return { ...s, lossDraft: { ...draft, [previous]: undefined } };
  }
  const match = /^(\d+(?:[.,]\d+)?)\s*(%|км|ч|₽|руб\.?|рублей|тыс\.?|тысяч)?$/i.exec(text.replace(/(\d)[ \u00a0\u202f](?=\d{3}(?:\D|$))/g, '$1'));
  if (!match) return;
  const suffix = match[2]?.toLowerCase();
  const amount = Number(match[1].replace(',', '.'));
  if (key !== 'unitValue') {
    const measure = unit(draft.kind);
    if (suffix && suffix !== measure || amount > (measure === '%' ? 100 : 1_000_000)) return;
    return { ...s, lossDraft: { ...draft, [key]: measure === '%' ? amount / 100 : amount } };
  }
  if (suffix && !/^(?:₽|руб|тыс)/.test(suffix)) return;
  const effect: Effect = { kind: draft.kind, baseline: draft.baseline!, automation: draft.automation!,
    ai: draft.ai!, unitValue: amount * (suffix?.startsWith('тыс') ? 1000 : 1) };
  if (!validEffects([effect])) return;
  return { ...s, effects: [effect], lossDraft: undefined };
}

const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 });
export function lossReview(effects?: Effect[]) {
  return effects?.map(effect => {
    const suffix = unit(effect.kind);
    const show = (n: number) => format.format(suffix === '%' ? n * 100 : n) + ' ' + suffix;
    return [units[effect.kind][0], 'Сейчас ' + show(effect.baseline), 'Автоматизация ' + show(effect.automation),
      'ИИ ' + show(effect.ai), units[effect.kind][1] + ' — ' + format.format(effect.unitValue) + ' ₽'].join('\n');
  }).join('\n') ?? '';
}


export function lossBreakdown(volume: number, effects?: Effect[]) {
  return (effects ?? []).map(effect => {
    const current = format.format(effect.baseline * volume * effect.unitValue);
    const automation = format.format(volume * effectPerItem(effect, 'automation'));
    const ai = format.format(volume * effectPerItem(effect, 'ai'));
    const label = effect.kind === 'conversion' ? 'Текущая маржа' : 'Оценка текущих потерь';
    return label + ' — ' + current + ' ₽ в месяц. В чистый эффект уже включено изменение за месяц' +
      ' при автоматизации ' + automation + ' ₽, при ИИ ' + ai + ' ₽.';
  }).join('\n');
}
