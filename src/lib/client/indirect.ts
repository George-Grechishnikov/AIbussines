import { factKeys, type FactKey } from '@/shared/fact-sources';
import { factFields, type WizardSession } from './diagnostic';

export const helpLabel = 'Не знаю, помогите посчитать';
export const cancelLabel = 'Ввести показатель напрямую';
export const unknown = /^(?:я )?(?:точно |пока |даже )?(?:не знаю|не уверен[а]?|не помню|нет данных|не считал[аи]?|помоги(?:те)? посчитать|без понятия|не могу оценить|сложно сказать|затрудняюсь|неизвестно)[.!]?$/i;

const prompts = {
  monthlyVolume: ['Сколько таких операций бывает в обычный рабочий день?', 'Сколько дней в месяц вы работаете в таком режиме?'],
  minutesPerItem: ['Вспомните одну смену или партию. Сколько минут суммарно ушло у сотрудников на эту работу? Можно ответить в часах.', 'Сколько операций выполнили за это время?'],
  hourlyCost: ['Сколько в месяц вы тратите на одного сотрудника с учётом выплат и взносов? Можно назвать примерную сумму в рублях.', 'Сколько рабочих часов у этого сотрудника за месяц?'],
  budget: ['Какую сумму в рублях вы можете откладывать каждый месяц на запуск проекта?', 'Сколько месяцев вы готовы копить до запуска? Учту только деньги, доступные к старту.'],
};

export function indirectStep(s: WizardSession) {
  const part = s.indirect;
  if (!part) return;
  return { question: prompts[part.key][part.first === undefined ? 0 : 1], choices: [cancelLabel] };
}

function parseAmount(text: string, key: FactKey, first: boolean) {
  const cleaned = text.toLowerCase().replace(/^(примерно|около|где-то|в среднем)\s+/, '')
    .replace(/(\d)[ \u00a0\u202f](?=\d{3}(?:\D|$))/g, '$1');
  const match = /^(\d+(?:[.,]\d+)?)\s*(.*?)\.?$/.exec(cleaned);
  if (!match) return;
  const n = Number(match[1].replace(',', '.'));
  const suffix = match[2].trim();
  if (!Number.isFinite(n)) return;
  if (!suffix) return n;
  const hours = /^(?:ч|час|часа|часов)$/;
  const count = /^(?:заявок|заказов|документов|операций|проверок|обращений|маршрутов|шт)(?: в день)?$/;
  if (first && key === 'minutesPerItem') {
    if (hours.test(suffix)) return n * 60;
    if (/^(мин|минут[ыа]?)$/.test(suffix)) return n;
  }
  if (first && (key === 'budget' || key === 'hourlyCost')) {
    if (/^(тыс\.?|тысяч[аи]?)(?:\s*(?:₽|руб|рублей))?$/.test(suffix)) return n * 1000;
    if (/^(₽|руб|рублей|р)$/.test(suffix)) return n;
  }
  if (first && key === 'monthlyVolume' && count.test(suffix)) return n;
  if (!first && (key === 'hourlyCost' && hours.test(suffix) || key === 'minutesPerItem' && count.test(suffix)
    || key === 'monthlyVolume' && /^(день|дня|дней)$/.test(suffix) || key === 'budget' && /^мес(?:яц(?:а|ев)?)?$/.test(suffix))) return n;
}

// Если человек сразу назвал дневной поток или оклад, спрашиваем только второй множитель.
export function indirectHint(key: FactKey, text: string) {
  const pattern = {
    monthlyVolume: /^(?:у нас |примерно |около )?([\d ,.]+)(?:\s*(?:заявок|заказов|операций|обращений|документов|проверок|маршрутов))?\s+(?:в день|за день|ежедневно)\.?$/i,
    hourlyCost: /^(?:оклад|зарплата|расходы на сотрудника)\s+(.+?)(?: в месяц)?$/i,
    budget: /^(?:можем |могу )?(?:откладывать|откладываем) (.+?) в месяц$/i,
    minutesPerItem: /^(?:на всю партию|на все заявки|на смену) (.+)$/i,
  }[key];
  const value = pattern.exec(text)?.[1].trim();
  if (!value) return;
  const first = parseAmount(value, key, true);
  if (first === undefined || first > 1e9) return;
  return { key, first };
}

export function indirectAnswer(s: WizardSession, text: string) {
  if (!s.indirect) return;
  const { key, first } = s.indirect;
  const n = parseAmount(text, key, first === undefined);
  if (n === undefined) return;
  if (first === undefined) {
    if (n > 1e9) return;
    return { session: { ...s, indirect: { key, first: n } }, note: '' };
  }
  if (n <= 0 || (key !== 'hourlyCost' && !Number.isInteger(n))) return;
  if (key === 'monthlyVolume' && n > 31 || key === 'hourlyCost' && n > 744) return;
  const field = factFields.find(f => f.key === key)!;
  const divide = key === 'hourlyCost' || key === 'minutesPerItem';
  const raw = divide ? first / n : first * n;
  if (!Number.isFinite(raw) || raw > field.max) return;
  const value = key === 'monthlyVolume' ? Math.round(raw) : Number(raw.toFixed(4));
  if (raw > 0 && value === 0) return;
  const formula = [first, divide ? '÷' : '×', n, raw === value ? '=' : '≈', value, field.unit].join(' ');
  return {
    note: field.label + ' — ' + formula.replace(/\.$/, '') + '. ',
    session: { ...s, indirect: undefined, draft: { ...s.draft, [key]: value },
      sources: { ...s.sources, [key]: 'calculated' as const }, formulas: { ...s.formulas, [key]: formula } },
  };
}

// После правки показателя прежняя формула и источник больше к нему не относятся.
export function updateSources(before: WizardSession, after: WizardSession, text = ''): WizardSession {
  const sources = { ...after.sources };
  const formulas = { ...after.formulas };
  for (const key of factKeys) {
    if (before.draft[key] === after.draft[key]) continue;
    if (after.indirect?.key === key) after = { ...after, indirect: undefined };
    if (after.sources?.[key] === 'calculated' && after.formulas?.[key] && after.formulas[key] !== before.formulas?.[key]) continue;
    delete formulas[key];
    if (after.draft[key] === null) delete sources[key];
    else sources[key] = /примерно|около|где-то|порядка|приблизительно/i.test(text) ? 'approximate' : 'reported';
  }
  return { ...after, sources, formulas };
}
