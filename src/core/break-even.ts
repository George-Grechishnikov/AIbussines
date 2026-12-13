import type { AnalysisInput } from '../shared/contracts';
import type { Effect } from '../shared/effects';
import { calculateCurrentMonthlyLabor, calculateEconomics, effectPerItem } from './economics';

type Investment = 'automation' | 'ai';
const quantity: Record<Effect['kind'], string> = {
  lostSales: 'сохранённых продаж', conversion: 'дополнительных продаж',
  errors: 'предотвращённых ошибок', defects: 'предотвращённых пропусков брака',
  waste: 'предотвращённых списаний', distance: 'км экономии пробега', downtime: 'ч сокращения простоя',
};

function roundUp(value: number, precision: number) {
  const scaled = value * precision;
  return Math.ceil(scaled - Number.EPSILON * scaled * 2) / precision;
}

// Разовый платёж ещё не вычитаем: как раз его допустимую величину и ищем.
export function setupLimit(input: AnalysisInput, strategy: Investment) {
  const plan = input[strategy];
  const extraPerItem = (input.effects ?? []).reduce(
    (total, effect) => total + effectPerItem(effect, strategy), 0,
  );
  const { netMonthly } = calculateEconomics(
    calculateCurrentMonthlyLabor(input), input.realizationFactor, plan,
    plan.timeReduction, extraPerItem * input.monthlyVolume,
  );
  // Округление вниз не позволяет выставить цену выше точки безубыточности.
  const maxSetupPrice = Math.floor(Math.max(0, netMonthly) * 12 * 100) / 100;
  const affordable = Math.min(input.budget, maxSetupPrice);
  return { maxSetupPrice, affordable };
}

// Каждый порог меняет один параметр, оставляя остальные на базовом уровне.
export function breakEven(input: AnalysisInput, strategy: Investment) {
  const plan = input[strategy];
  const monthlyCost = plan.monthlyCost + plan.setupCost / 12;
  const labor = calculateCurrentMonthlyLabor(input) * input.realizationFactor;
  const effects = input.effects ?? [];
  const gain = (effect: Effect) => effectPerItem(effect, strategy) * input.monthlyVolume;
  const extra = effects.reduce((total, effect) => total + gain(effect), 0);
  const gap = Math.max(0, monthlyCost - extra);
  const timePercent = gap === 0 ? 0 : gap > labor ? null : roundUp(gap / labor * 100, 100);
  const targets = effects.map(effect => {
    const other = effects.filter(item => item !== effect).reduce((sum, item) => sum + gain(item), 0);
    const required = Math.max(0, monthlyCost - labor * plan.timeReduction - other);
    const available = input.monthlyVolume * (effect.kind === 'conversion' ? 1 - effect.baseline : effect.baseline);
    const continuous = effect.kind === 'distance' || effect.kind === 'downtime';
    const units = required === 0 ? 0 : roundUp(required / effect.unitValue, continuous ? 100 : 1);
    const achievable = Number.isFinite(units) && units <= available + Number.EPSILON * available * 2;
    return { kind: effect.kind, required, units: achievable ? units : null };
  });
  return { monthlyCost, timePercent, targets };
}

const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export function breakEvenText(input: AnalysisInput, strategy: Investment) {
  const { monthlyCost, timePercent, targets } = breakEven(input, strategy);
  const { maxSetupPrice, affordable } = setupLimit(input, strategy);
  const ceiling = maxSetupPrice === 0
    ? 'Базовый прогноз не позволяет окупить платное внедрение за 12 месяцев.'
    : 'Предельная цена внедрения за 12 месяцев работы — ' + format.format(maxSetupPrice) + ' ₽.' +
      (affordable < maxSetupPrice ? ' С учётом бюджета — до ' + format.format(affordable) + ' ₽.' : '');
  if (!monthlyCost && !targets.length) return 'При текущей цене расходов нет. ' + ceiling;
  const prefix = ceiling + ' Для окупаемости за 12 месяцев нужно покрывать ' + format.format(roundUp(monthlyCost, 100)) + ' ₽ в месяц.';
  const time = timePercent === null ? 'Даже полное высвобождение времени не покрывает расходы.'
    : timePercent === 0 ? 'Дополнительная экономия времени не требуется.'
    : 'Сокращение времени на операцию — минимум ' + format.format(timePercent) + '%.';
  if (!targets.length) return prefix + ' ' + time;
  const assumed = format.format(input[strategy].timeReduction * 100);
  const lines = targets.map(({ kind, units, required }) => {
    if (units === null) return 'Даже максимальное улучшение показателя не покроет разницу в ' + format.format(required) + ' ₽/мес. при текущем объёме и цене.';
    if (!units) return 'Достаточно сохранить текущий уровень отраслевого показателя.';
    return 'Необходимый результат за месяц — минимум ' + format.format(units) + ' ' + quantity[kind] + '.';
  });
  const condition = 'При сокращении времени на ' + assumed + '% ';
  const requirements = lines.map(line => condition + line[0].toLowerCase() + line.slice(1));
  return [prefix, ...requirements, 'При базовом отраслевом прогнозе — ' + time[0].toLowerCase() + time.slice(1)].join(' ');
}
