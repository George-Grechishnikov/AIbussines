import type { Readiness } from "../shared/contracts";

const criteria = {
  baselineMeasured: { weight: 25, label: "исходные замеры", requiredForAutomation: true },
  dataAvailable: { weight: 25, label: "наличие цифровых данных", requiredForAutomation: false },
  integrationPossible: { weight: 20, label: "возможность интеграции", requiredForAutomation: true },
  processOwner: { weight: 15, label: "ответственный за процесс", requiredForAutomation: true },
  dataAccessAllowed: { weight: 15, label: "разрешение на использование данных", requiredForAutomation: true },
} satisfies Record<keyof Readiness, { weight: number; label: string; requiredForAutomation: boolean }>;

const MINIMUM_AI_SCORE = 70;

export function assessReadiness(readiness: Readiness) {
  let score = 0;
  let knownWeight = 0;
  const missing: (keyof Readiness)[] = [];
  const commonBlockers: string[] = [];
  const aiBlockers: string[] = [];

  for (const key of Object.keys(criteria) as (keyof Readiness)[]) {
    const { weight, label, requiredForAutomation } = criteria[key];
    const answer = readiness?.[key] ?? null;

    if (answer === true) {
      score += weight;
      knownWeight += weight;
      continue;
    }

    if (answer === null) {
      missing.push(key);
    } else if (answer === false) {
      knownWeight += weight;
    } else {
      throw new Error(`readiness.${key} должно быть true, false или null.`);
    }

    const reason = answer === null
      ? `Нет ответа по критерию «${label}».`
      : `Не выполнен критерий «${label}».`;
    if (requiredForAutomation) {
      commonBlockers.push(reason);
    } else {
      aiBlockers.push(reason);
    }
  }

  if (score < MINIMUM_AI_SCORE) {
    aiBlockers.push(`Для внедрения ИИ нужно минимум ${MINIMUM_AI_SCORE} баллов готовности. Сейчас ${score}.`);
  }

  return {
    score,
    knownWeight,
    missing,
    commonBlockers,
    aiBlockers: [...commonBlockers, ...aiBlockers],
  };
}
