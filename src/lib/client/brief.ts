import { describesTables, spreadsheet } from '@/shared/work-topic';
import { sectorOpening, sectorReadiness, sectorGoal } from './sector-interview';
import { isQuestion, routeMessage, companyFrom, companyQuestion, missingCompany, nameAnswer } from './consultation';
import type { ChatMessage, Draft } from '@/shared/contracts';
import { factFields, type WizardSession } from './diagnostic';
import { directAnswer, nextStep } from './interview';
import { questionPlan } from './dialogue';

export const intro = 'Здравствуйте, я Роса!';
export const invitation = 'Познакомимся? Расскажите о компании и трудностях в работе или сразу перейдите к вопросам. По ответам я сравню варианты и подготовлю паспорт проекта.';
export const welcome: ChatMessage = { role: 'assistant', content: intro + ' ' + invitation };
export const skip = 'Перейти к цифрам';
export const goalQuestion = 'Что вы хотите изменить в первую очередь? Например, сократить время ответа или уменьшить число ошибок.';
export const asksGoal = (s: WizardSession) => !!(s.context && s.draft.process && !s.objective && !s.skipObjective && !s.report);

export const asksName = (s: WizardSession) => !asksGoal(s) && missingCompany(s) && (nextStep(s).kind === 'review' || !!s.report);
export const reviewReady = (s: WizardSession) => !asksGoal(s) && !missingCompany(s) && nextStep(s).kind === 'review';

export function promptFor(s: WizardSession) {
  if (asksGoal(s)) return sectorGoal(s) ?? goalQuestion;
  if (asksName(s)) return companyQuestion;
  if (s.report) return 'Расчёт готов. Что вы хотите уточнить?';
  if (!s.draft.process) {
    const opening = sectorOpening(s);
    if (opening) return opening;
  }
  if (!s.draft.process && s.introduction === 'skip') return 'Какой рабочий процесс вы хотите упростить?';
  const step = nextStep(s);
  if (step.kind === 'readiness') return sectorReadiness(s)?.[step.key] ?? step.question;
  if (step.kind === 'process' && s.context && s.projectDraft.task) {
    return 'Расскажите, как сейчас проходит эта работа. Вспомните последний случай, когда что-то пошло не так.';
  }
  if (step.kind === 'process' && !s.context) return 'Расскажите, чем занимается ваша компания и что сейчас отнимает больше всего времени.';
  if (step.kind === 'process' && s.context) return 'Какой процесс разберём? Опишите, кто что делает сейчас и где возникают трудности.';
  if (step.kind === 'number') {
    const plan = questionPlan(s);
    if (!plan.discovery) return plan.fallback;
  }
  return step.question;
}

export function history(s: WizardSession): ChatMessage[] {
  return s.messages.length ? s.messages : [welcome];
}

// Apply only explicit units, so a hotel room count is never treated as monthly volume.
export function statedFacts(content: string) {
  const values: Partial<Omit<Draft, 'readiness' | 'process'>> = {};
  const text = content.toLowerCase()
    .replace(/(?:хотим|цель|сократить|уменьшить|ускорить)[^.?!;,]*/g, '')
    .replace(/(\d)[ \u00a0\u202f](?=\d{3}(?:\D|$))/g, '$1')
    .replace(/(?:в|за) месяц\s+(?:около |примерно )?(\d+\s*(?:тыс[а-я.]*|млн)?)(?=\s*(?:таблиц|таблич|проверк|проверок|маршрут|прогноз|заяв|заказ|обращен|операц|документ|звон|брон|сч[её]т))/g, '$1 в месяц');
  const patterns = {
    monthlyVolume: /(\d+)\s*(тыс[а-я.]*|млн)?\s*(?:таблиц\p{L}*|таблич\p{L}*|проверок|проверк\p{L}*|маршрут\p{L}*|прогноз\p{L}*|заяв\p{L}*|операц\p{L}*|счет\p{L}*|счёт\p{L}*|бронирован\p{L}*|брон\p{L}*|заказ\p{L}*|документ\p{L}*|звон\p{L}*|обращен\p{L}*|шт\.?)?\s*(?:в|за|\/)\s*мес/u,
    minutesPerItem: /(\d+(?:[,.]\d+)?)\s*()мин(?:ут[аы]?|\.?)(?![а-я])/,
    hourlyCost: /(\d+(?:[,.]\d+)?)\s*(тыс[а-я.]*|млн)?\s*(?:₽|руб[а-я.]*|р\.)?\s*(?:в|за|\/)\s*ч(?:ас)?(?![а-я])|(?:час (?:работы|сотрудника)|ставка|час стоит|стоимость часа)[^\d.!?]{0,20}(\d+(?:[,.]\d+)?)\s*(тыс[а-я.]*|млн)?/,
    budget: /бюджет[а-я]*[^\d.!?]{0,32}(\d+(?:[,.]\d+)?)\s*(тыс[а-я.]*|млн)?/,
  };
  for (const field of factFields) {
    const match = patterns[field.key].exec(text);
    if (!match) continue;
    const before = text.slice(0, match.index);
    if (/^\d/.test(match[0]) && /(?:[-−]|\d[.,])$/.test(before)) continue;
    if (field.key === 'monthlyVolume' && /(?:теряем|пропускаем|потеряли|пропущено)\s*$/i.test(before)) continue;
    const unit = match[2] || match[4];
    const value = Number((match[1] ?? match[3]).replace(',', '.')) * (unit === 'млн' ? 1e6 : unit ? 1000 : 1);
    if (value <= field.max && (field.step !== 1 || Number.isInteger(value))) values[field.key] = value;
  }
  return values;
}

export function chatIntent(s: WizardSession, text: string) {
  // A named correction replaces the old fact. A question about a hypothetical value must not.
  if (s.draft.process && !isQuestion(text) && /^(?:исправ|уточн|измени|поправ|теперь|новый объём|на самом деле)/i.test(text)
      && Object.keys(statedFacts(text)).length) return;
  return routeMessage(s, text);
}

export function localReply(s: WizardSession, content: string): Partial<WizardSession> | undefined {
  const facts = statedFacts(content);
  if (asksName(s) && !Object.keys(facts).length) {
    const companyName = nameAnswer(content);
    return companyName ? { companyName } : {};
  }
  if (!s.draft.process && /^(?:привет|добрый день|здравствуйте|давайте познакомимся)[.! ]*$/i.test(content)) return {};
  if (asksGoal(s)) {
    if (content === skip || /^пропустить|^не знаю$/i.test(content)) return { skipObjective: true };
    const numeric = directAnswer(s, content);
    if (numeric && nextStep(s).kind === 'number') return { ...numeric, skipObjective: true };
    if (!Object.keys(facts).length || /хотим|цель|сократ|уменьш|ускор|сниз|избав|нужно/i.test(content)) {
      return { objective: content, draft: { ...s.draft, ...facts } };
    }
    return { draft: { ...s.draft, ...facts }, skipObjective: true };
  }
  const step = nextStep(s);
  if (step.kind === 'readiness') {
    if (/^(?:да|есть|можно|разрешено|назначен|измеряли|возможно)(?:[,! ]|$)/i.test(content)) return directAnswer(s, 'Да');
    if (/^(?:нет|нельзя|не измеряли|не назначен|невозможно|запрещено)(?:[,! ]|$)/i.test(content)) return directAnswer(s, 'Нет');
    if (/^(?:не знаю|не уверен|пока неизвестно|нужно уточнить)/i.test(content)) return directAnswer(s, 'Не знаю');
  }
  if (step.kind === 'number') {
    const short = /^(\d+(?:[,.]\d+)?)\s*(тыс[а-я.]*|млн)\s*(?:₽|руб[а-я.]*|р\.)?$/i.exec(content);
    if (short && step.fact.key !== 'minutesPerItem' && !(step.fact.key === 'monthlyVolume' && /₽|руб|р\./i.test(content))) return directAnswer(s, String(Number(short[1].replace(',', '.')) * (short[2].toLowerCase() === 'млн' ? 1000000 : 1000)));
  }
  const direct = directAnswer(s, content.trim().replace(/^(?:примерно|около|где-то|в среднем|порядка)\s+(?=\d)/i, ''));
  if (direct) return direct;
  if (s.draft.process && Object.keys(facts).length) return { draft: { ...s.draft, ...facts }, report: null, simulation: null };
}

export function fromDescription(s: WizardSession, content: string, extracted?: Draft) {
  const first = !s.draft.process;
  const sentences = content.split(/(?<=[.!?])\s+/);
  const target = sentences.find(line => /(?:^|[, ]+)(?:хотим|хочу|цель|нужно (?:сократить|ускорить|снизить|уменьшить|избавиться|обнаруживать)|хотелось бы|как (?:сократить|ускорить|уменьшить|снизить))/i.test(line));
  const description = sentences.filter(line => line !== target && !/^(?:[\d\s]+(?:заяв|операц|заказ|документ|минут|руб)|бюджет|стоимость часа|объ[её]м)/i.test(line)).join(' ');
  const context = first ? [s.context, description || content].filter(Boolean).join(' ').slice(0, 4000) : s.context;
  const objective = s.objective || target;
  const draft = { ...(extracted ?? s.draft) };
  if (first) {
    const companyOnly = !s.context && /ооо|отель|компани|сеть |магазин|фирм|клиник|предприяти/i.test(content)
      && !/заяв|брон|документ|обраб|сч[её]т|заказ|провер|вручную|проблем|теря|ошиб|звон|ответ|отч[её]т|продаж/i.test(content);
    if (companyOnly) draft.process = null;
    else if (!draft.process && /[а-яa-z]/i.test(content)) {
      const action = sentences.find(line => /вручную|перенос|обраб|ответ|отвеча|провер|заяв|брони|заказ/i.test(line));
      draft.process = /бронирован/i.test(content) ? 'Обработка заявок на бронирование'
        : (action ?? description ?? content).slice(0, 300).trim() || null;
    }
  }
  // Категория из анкеты не должна подменять явно описанную работу.
  const tables = first && describesTables(content);
  const inventedRequests = first && /заяв|обращен/i.test(draft.process ?? '')
    && !/заяв|обращен|брон|запис|запрос/i.test(content);
  if (inventedRequests) draft.process = content.trim().slice(0, 300);
  if (tables && (inventedRequests || !spreadsheet.pattern.test(draft.process ?? '') || /пилим|пилить/i.test(draft.process ?? ''))) {
    draft.process = /excel|эксел|эксэл|xlsx/i.test(content) ? 'Подготовка таблиц Excel' : 'Подготовка таблиц';
  }
  const facts = statedFacts(content);
  if (first && !draft.process && facts.monthlyVolume === undefined) draft.monthlyVolume = null;
  for (const {key} of factFields) {
    if (s.draft[key] !== null) draft[key] = s.draft[key];
    else if (draft[key] !== null && Object.entries(facts).some(([k,v]) => k !== key && v === draft[key])) draft[key] = null;
  }
  if (s.draft.monthlyVolume === null && facts.monthlyVolume === undefined &&
      /(?:теряем|потеряли|пропускаем|пропущено|брак|дефект|ошибок|филиал|сотрудник|кабинет|в день|в неделю|номеров)/i.test(content)) {
    draft.monthlyVolume = null;
  }
  if (target && s.draft.minutesPerItem === null && facts.minutesPerItem === undefined && /мин/i.test(target)) draft.minutesPerItem = null;
  const projectDraft = { ...s.projectDraft };
  if (inventedRequests && projectDraft.task === 'requests') {
    delete projectDraft.task;
    delete projectDraft.target;
  }
  if (tables && projectDraft.task !== 'documents') {
    projectDraft.task = 'documents';
    delete projectDraft.target;
  }
  return { companyName: s.companyName || companyFrom(content), context, objective, draft: { ...draft, ...facts },
    ...((tables || inventedRequests) && { projectDraft }) };

}

export function assistantText(s: WizardSession, reply: string, answering: boolean) {
  const follow = promptFor(s);
  if (!reply) return 'ИИ сейчас не ответил. ' + (answering ? 'Попробуйте задать вопрос ещё раз.' : follow);
  if (!answering || s.report || reviewReady(s)) return reply;
  if (reply.trim().endsWith('?') || reply.includes(follow)) return reply;
  return reply + '\n\n' + follow;
}
export function introductionReply(s: WizardSession, reply: string) {
  const statement = reply.trim().split(/(?<=[.!?])\s+/)[0].replace(/^((?:Я|я) )?([Пп])онял(?=[,.! ]|$)/, '$1$2оняла');
  return [/[?\d₽]/.test(statement) ? '' : statement, promptFor(s)].filter(Boolean).join('\n\n');
}
