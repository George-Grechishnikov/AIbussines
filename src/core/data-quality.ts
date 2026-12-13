import type { AnalysisInput, AnalysisResult } from '../shared/contracts';
import { factKeys, sourceLabels } from '../shared/fact-sources';
import { DIAGNOSTIC_FIELDS } from '../shared/diagnostic-fields';
import { analyze } from './index';

// Проверяем устойчивость решения при изменении одной величины за раз.
// Это стресс-тест, а не вероятность правильности прогноза.
export function dataQuality(input: AnalysisInput, result: AnalysisResult) {
  const sources = factKeys.map(key => input.sources?.[key] ?? 'reported');
  const documented = sources.filter(item => item === 'document' || item === 'crm').length;
  const uncertain = sources.filter(item => ['approximate', 'calculated', 'demo', 'simulated'].includes(item)).length;
  const detail = factKeys.map((key, index) => DIAGNOSTIC_FIELDS[key].label + ' — ' + sourceLabels[sources[index]]);
  const bounds = { monthlyVolume: 10_000_000, minutesPerItem: 1440, hourlyCost: 1e9, budget: 1e9 };
  const sensitive: string[] = [];
  const selected = result.variants.find(item => item.strategy === result.recommendation);
  let largestChange = 0;
  let largestField = '';
  for (const key of factKeys) {
    for (const factor of [0.9, 1.1]) {
      const value = input[key] * factor;
      const adjusted = key === 'monthlyVolume' ? Math.round(value) : value;
      if (adjusted > bounds[key] || adjusted === input[key]) continue;
      const scenario = analyze({ ...input, [key]: adjusted });
      const name = DIAGNOSTIC_FIELDS[key].label.toLowerCase();
      if (scenario.recommendation !== result.recommendation && !sensitive.includes(name)) sensitive.push(name);
      const variant = scenario.variants.find(item => item.strategy === selected?.strategy);
      if (variant && selected) {
        const change = Math.abs(variant.base.netYear - selected.base.netYear);
        if (change > largestChange + 0.01) {
          largestChange = change;
          largestField = name;
        }
      }
    }
  }
  const summary = 'Из четырёх исходных показателей по CRM или документам со слов пользователя — ' + documented +
    ', расчётных или оценочных — ' + uncertain + '.';
  const sensitivity = sensitive.length
    ? 'При изменении на 10% выбор стратегии меняется. Проверьте в первую очередь — ' + sensitive.join(', ') + '.'
    : 'В проверенных сценариях при изменении каждой исходной цифры по отдельности на ±10% выбор стратегии сохраняется.';
  const assumptions = input.effects?.some(effect => effect.estimated?.length)
    ? 'Есть гипотезы Росы по отраслевому эффекту. Проверьте их на пилоте.' : '';
  const impact = largestField
    ? ' При изменении показателя «' + largestField + '» на 10% годовой эффект выбранной стратегии меняется примерно на ' +
      Math.round(largestChange).toLocaleString('ru-RU') + ' ₽.' : '';
  return { detail, summary, sensitivity: sensitivity + impact, assumptions };
}
