import type { WizardSession } from './diagnostic';
import { recommendationTitles, strategyTitles } from './diagnostic';
import { nextStep } from './interview';

export const startChoices = ['Да, познакомимся', 'Нет, сразу к вопросам'] as const;
export const companyQuestion = 'Как называется ваша компания? Я укажу название в паспорте проекта.';
export const starting = (s: WizardSession) => !s.draft.process && !s.context && !s.introduction && !s.report;
export const missingCompany = (s: WizardSession) => !s.demo && !s.companyName?.trim();
export const isQuestion = (text: string) => /[?？]\s*$|^(?:как |зачем |почему |что такое |можно ли |расскажи|объясни|подскажи|какие |сколько )/i.test(text);

export function companyFrom(text: string) {
  const match = /(?:ооо|ип|ао|компани[яию]|гостиниц[аы]|отель|фирм[аы]|магазин|клиник[аи]|названи[ея](?: компании)?|называемся|называется)\s*(?:называется\s*)?[:—-]?\s*[«"“„]([^»"”\n]{1,120})[»"”]/iu.exec(text)
    ?? /(?:компания называется|название компании|мы называемся|компанию зовут|называется)\s*[:—-]?\s*([^,.!?\n;]{1,120})/iu.exec(text)
    ?? /(?:^|\s)(?:ООО|ИП|АО|[Кк]омпания|[Фф]ирма|[Оо]тель|[Гг]остиница|[Мм]агазин|[Кк]линика)\s+([А-ЯЁA-Z][\p{L}\d-]*(?:\s+[А-ЯЁA-Z][\p{L}\d-]*){0,4})/u.exec(text);
  const value = match?.[1].split(/\s+(?:и мы|мы |занимается|находится|специализируется|в городе|в сфере)/i)[0].trim();
  return value && !/^(?:в|у|мы|по|занимается|находится|называется|работает)(?: |$)/i.test(value) ? value : undefined;
}

export function nameAnswer(text: string) {
  const value = companyFrom(text) || text.trim().replace(/^[«"“]|[»"”.!]+$/g, '').trim();
  return value.length <= 120 && /[\p{L}\d]/u.test(value) && !/^(?:да|нет|не знаю|пропустить|не хочу|без названия|не скажу|подтверждаю расч[её]т)$/i.test(value) && !isQuestion(text)
    ? value : undefined;
}

export function routeMessage(s: WizardSession, text: string) {
  if (starting(s)) {
    const reply = text.toLowerCase().replace(/[.!?]+$/, '').trim();
    if (/^(?:нет|не хочу|не будем|без знакомства|пропустить|пропускаю|сразу к вопросам|давайте тест|тест|пройти тест|начать тест|не хочу знакомиться|сразу тест|давайте сразу к вопросам|давайте сразу тест|пропустить знакомство|нет спасибо|не хочу разговаривать)(?:[, ]+(?:спасибо|давайте|сразу|к вопросам|к тесту|тест|без знакомства))*$/.test(reply)) return 'skip';
    if (/^(?:привет|здравствуйте|добрый день|да|давайте|хочу|согласен|согласна|конечно|готов|готова|познакомимся|давайте познакомимся|давай|хорошо)(?:[, ]+(?:давайте|познакомимся|познакомиться|конечно|хочу))*$/.test(reply)) return 'meet';
  }
  if (!missingCompany(s) && (s.report || (nextStep(s).kind === 'review' && (!s.context || s.objective || s.skipObjective)))) return 'answer';
  if (isQuestion(text) && (s.report || !/[.!]\s+\S/.test(text))) return 'answer';
}

export type Intent = NonNullable<ReturnType<typeof routeMessage>>;

export async function consult(s: WizardSession, text: string, intent: Intent, signal: AbortSignal, currentQuestion?: string) {
  const report = s.simulation ?? s.report;
  const facts = report?.input ?? s.draft;
  const context = [
    currentQuestion && 'Текущий вопрос диагностики: ' + currentQuestion,
    s.companyName ? 'Название компании клиента: ' + s.companyName : 'Клиент ещё не назвал компанию.',
    s.context?.slice(0, 400), s.objective?.slice(0, 350), 'Процесс: ' + (facts.process ?? 'не указан'),
    'Операций в месяц: ' + facts.monthlyVolume, 'Минут на операцию: ' + facts.minutesPerItem,
    'Цена часа в рублях: ' + facts.hourlyCost, 'Бюджет в рублях: ' + facts.budget,
    ...(report ? [
      'Рекомендация: ' + recommendationTitles[report.result.recommendation],
      ...report.result.reasons,
      ...report.result.variants.map(v => strategyTitles[v.strategy] + ': чистый эффект за год ' + v.base.netYear + ' ₽, за месяц ' + v.base.netMonthly + ' ₽'),
    ] : ['Расчёт ещё не подтверждён.']),
  ].filter(Boolean).join('\n').slice(0, 3000);
  try {
    const response = await fetch('/api/interview', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(125000)]),
      body: JSON.stringify({ intent, context, companyName: s.companyName?.trim() || undefined, messages: [...s.messages.slice(-4), { role: 'user', content: text }] }),
    });
    if (response.ok) {
      const data = await response.json();
      if (typeof data.reply === 'string' && data.reply.trim()) return data.reply.trim();
    }
  } catch { /* The caller can still continue the questionnaire. */ }
  return '';
}
