export const effectLabels = {
  lostSales: "Возврат потерянных продаж",
  conversion: "Рост конверсии",
  defects: "Снижение брака",
  errors: "Сокращение ошибок",
  waste: "Снижение списаний",
  downtime: "Сокращение простоя",
  distance: "Сокращение пробега",
};

export type Effect = {
  kind: keyof typeof effectLabels;
  baseline: number;
  automation: number;
  ai: number;
  unitValue: number;
  estimated?: ('automation' | 'ai')[];
};

// Сценарии чувствительности, а не отраслевые нормативы.
export function estimateLevel(kind: Effect['kind'], baseline: number, share = 0.3) {
  return kind === 'conversion' ? baseline + (1 - baseline) * share : baseline * (1 - share);
}

export function validEffects(effects: Effect[]) {
  const seen = new Set<string>();
  for (const effect of effects) {
    if (!effect || !Object.hasOwn(effectLabels, effect.kind)) return false;
    if (effect.estimated !== undefined) {
      if (!Array.isArray(effect.estimated) || new Set(effect.estimated).size !== effect.estimated.length) return false;
      for (const strategy of effect.estimated) {
        if (strategy !== 'automation' && strategy !== 'ai') return false;
        if (Math.abs(effect[strategy] - estimateLevel(effect.kind, effect.baseline)) > 1e-9) return false;
      }
    }
    const group = effect.kind === "lostSales" ? "conversion" : effect.kind;
    if (seen.has(group)) return false;
    seen.add(group);
    const limit = group === "distance" || group === "downtime" ? 1_000_000 : 1;
    for (const value of [effect.baseline, effect.automation, effect.ai]) {
      if (!Number.isFinite(value) || value < 0 || value > limit) return false;
    }
    if (!Number.isFinite(effect.unitValue) || effect.unitValue < 0 || effect.unitValue > 1e9) return false;
  }
  return true;
}
