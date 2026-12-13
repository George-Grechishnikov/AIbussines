import { spreadsheet } from '@/shared/work-topic';
import { sectorGoal, sectorReadiness } from './sector-interview';
import { nextStep } from './interview';
import type { WizardSession } from './diagnostic';

const byTask = {
  requests: { pattern: /заяв|обращен/i, plural: 'обращений', single: 'одно обращение' },
  documents: { pattern: /документ/i, plural: 'документов', single: 'один документ' },
  inspection: { pattern: /провер/i, plural: 'проверок', single: 'одну проверку' },
  forecasting: { pattern: /прогноз/i, plural: 'прогнозов', single: 'один прогноз' },
  routing: { pattern: /маршрут/i, plural: 'маршрутов', single: 'один маршрут' },
};

const topics = [
  { pattern: /заяв|обращен/i, plural: 'заявок', single: 'одну заявку' },
  { pattern: /сч[её]т/i, plural: 'счетов', single: 'один счёт' },
  { pattern: /документ/i, plural: 'документов', single: 'один документ' },
  { pattern: /заказ/i, plural: 'заказов', single: 'один заказ' },
  { pattern: /звон/i, plural: 'звонков', single: 'один звонок' },
];

export function questionPlan(session: WizardSession) {
  const step = nextStep(session);
  const process = session.draft.process ?? '';
  const first = session.messages.find(item => item.role === 'user')?.content ?? '';
  const task = session.projectDraft.task;
  const selected = task && Object.hasOwn(byTask, task) ? byTask[task] : undefined;
  const explicit = topics.find(item => item.pattern.test(process));
  const topic = spreadsheet.pattern.test(process) ? spreadsheet
    : explicit ?? (selected?.pattern.test(process) ? selected : topics.find(item => item.pattern.test(first)));
  if (process && session.context && !session.objective && !session.skipObjective && !session.report) {
    return {
      discovery: false,
      goal: 'Уточни желаемый результат для этого процесса. Спроси, что должно измениться для клиента, без запроса цифр.',
      fallback: topic === spreadsheet ? 'Что сейчас приходится повторять вручную — перенос данных, заполнение формул или сборку итоговой таблицы?' : sectorGoal(session) ?? (/пропуска|теря|теряют/i.test(first) && /заяв|обращен/i.test(first)
        ? 'Что для вас важнее сейчас — заметить каждое обращение или быстрее ответить тем, кто уже написал?'
        : 'По каким изменениям в работе команды вы поймёте, что ситуация улучшилась?'),
      accepts: (text: string) => !/сколько|бюджет|какая компания/i.test(text) && (!selected || selected.pattern.test(text)),
    };
  }
  const discovery = session.messages.length === 1 && step.kind === 'number' && step.fact.key === 'monthlyVolume';
  if (discovery) {
    return {
      discovery,
      goal: 'Разберись в трудности клиента. Уточни на конкретном примере, на каком этапе возникает проблема. Пока не спрашивай о количестве, времени или деньгах.',
      fallback: topic ? 'Давайте разберём один случай. Вспомните ' + topic.single + ' — на каком этапе возникла сложность?' :
        'Вспомните последний раз, когда это произошло. Что именно пошло не так?',
      accepts: (text: string) => !/сколько|бюджет|месяц/i.test(text),
    };
  }
  if (step.kind === 'number') {
    const goals = {
      monthlyVolume: ['Уточни общее количество '+ (topic?.plural ?? 'таких случаев') +' за обычный месяц.', /сколько.*месяц/i],
      minutesPerItem: ['Уточни время в минутах на '+ (topic?.single ?? 'один такой случай') +'.', /минут/i],
      hourlyCost: ['Спроси стоимость часа труда сотрудника в рублях.', /час/i],
      budget: ['Уточни доступный разовый бюджет на внедрение в рублях.', /бюджет|потратить|вложить|выделить/i],
    } as const;
    const key = step.fact.key;
    const [goal, pattern] = goals[key];
    let fallback: string = step.question;
    if (topic && step.fact.key === 'monthlyVolume') fallback = 'Сколько примерно ' + topic.plural + ' у вас бывает за обычный месяц?';
    if (topic && step.fact.key === 'minutesPerItem') fallback = 'А сколько минут сотрудник обычно тратит на ' + topic.single + '?';
    if (step.fact.key === 'hourlyCost') fallback = 'Чтобы перевести время в деньги, сколько примерно стоит час работы этого сотрудника в рублях?';
    if (step.fact.key === 'budget') fallback = 'Какую сумму в рублях вы готовы выделить на запуск, если расчёт покажет выгоду?';
    function accepts(text: string) {
      if (!pattern.test(text)) return false;
      if (key !== 'monthlyVolume' && key !== 'minutesPerItem') return true;
      if (/пропус|пропущ|пропад|теря|потер|ошиб|заявлен|за день|в неделю/i.test(text)) return false;
      return !topic || topic.pattern.test(text);
    }
    return { discovery, goal, fallback, accepts };
  }
  if (step.kind === 'readiness') {
    const patterns = {
      baselineMeasured: /измер|замер|фиксир|уч[её]т/i,
      dataAvailable: /цифров|электрон|данны|пример/i,
      integrationPossible: /интегр|подключ|связать/i,
      processOwner: /отвеча|ответствен/i,
      dataAccessAllowed: /разреш|право|согласие/i,
    };
    return { discovery, goal: 'Спроси своими словами с ответом да или нет: ' + step.question,
      fallback: step.question, accepts: (text: string) => patterns[step.key].test(text) };
  }
  return { discovery, goal: '', fallback: step.question, accepts: () => false };
}

export async function followUp(session: WizardSession, signal: AbortSignal) {
  const plan = questionPlan(session);
  const last = session.messages.at(-1)?.content ?? '';
  const step = nextStep(session);
  const offerChoices = Boolean(session.context && session.draft.process && !session.objective && !session.skipObjective && !session.report);
  if (plan.goal) {
    const topic = session.draft.process ?? '';
    const history = session.messages.slice(-5);
    const context = session.context?.split('Направление диагностики:')[0];
    if (context) history.unshift({ role: 'user', content: context.slice(0, 400) });
    if (session.objective) history.unshift({ role: 'user', content: session.objective.slice(0, 250) });
    try {
      const response = await fetch('/api/interview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
        body: JSON.stringify({
          offerChoices, process: topic.slice(0, 300), messages: history,
          goal: step.kind === 'readiness' && !offerChoices
            ? 'Спроси своими словами с ответом да или нет: ' + (sectorReadiness(session)?.[step.key] ?? step.question)
            : plan.goal,
        }),
      });
      if (response.ok) {
        const { reply, choices } = await response.json();
        if (typeof reply === 'string' && reply.endsWith('?') && (offerChoices || plan.accepts(reply))) {
          return { ...plan, reply, choices: offerChoices && Array.isArray(choices) ? choices as string[] : [] };
        }
      }
    } catch { /* При недоступной модели сохраняем уже собранные факты. */ }
  }
  if (step.kind === 'readiness') {
    const question = sectorReadiness(session)?.[step.key];
    if (question) return { ...plan, reply: question };
  }
  if (!session.report && step.kind === 'number' && /зачем|почему|для чего|как (узнать|посчитать|оценить)/i.test(last)) {
    const explanations = {
      monthlyVolume: 'От объёма зависит, успеет ли экономия покрыть затраты на запуск. Можно взять общее число за последний полный месяц из журнала или CRM.',
      minutesPerItem: 'Нам нужно время самого сотрудника. Возьмите несколько обычных случаев и усредните минуты работы без ожидания ответа клиента.',
      hourlyCost: 'Так мы оценим стоимость освободившегося времени. Разделите месячные расходы на сотрудника на число рабочих часов в этом месяце.',
      budget: 'Даже выгодный проект может оказаться слишком дорогим для запуска. Укажите доступную разовую сумму, включая ноль.',
    };
    return { ...plan, reply: explanations[step.fact.key] + ' ' + plan.fallback };
  }
  return { ...plan, reply: plan.fallback };
}
