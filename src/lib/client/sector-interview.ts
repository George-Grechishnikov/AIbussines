import type { Industry, Task } from '@/shared/matching';
import type { WizardSession } from './diagnostic';

// Примеры помогают выбрать эпизод для разбора. Они не становятся фактами о компании.
type Sector = Record<Task, string> & { system: string; work: string };

const sectors: Record<Industry, Sector> = {
  medicine: {
    requests: 'запись пациента или перенос приёма', documents: 'направление или выписка',
    inspection: 'проверка заполнения медкарты', forecasting: 'загрузка врачей по специальностям',
    routing: 'выезды врачей на дом', system: 'медицинской системой', work: 'в клинике',
  },
  agriculture: {
    requests: 'заявка на поставку урожая', documents: 'накладная на партию продукции',
    inspection: 'сортировка урожая по качеству', forecasting: 'спрос на продукцию в сезон',
    routing: 'вывоз урожая с полей', system: 'системой учёта хозяйства', work: 'в хозяйстве',
  },
  manufacturing: {
    requests: 'заявка на изготовление детали', documents: 'наряд или спецификация',
    inspection: 'проверка изделия на брак', forecasting: 'спрос на продукцию по артикулам',
    routing: 'доставка деталей между цехами', system: 'системой управления производством', work: 'на производстве',
  },
  logistics: {
    requests: 'заявка на перевозку', documents: 'транспортная накладная',
    inspection: 'проверка груза при приёмке', forecasting: 'загрузка транспорта по направлениям',
    routing: 'доставка с учётом временных окон', system: 'системой управления перевозками', work: 'при перевозках',
  },
  retail: {
    requests: 'обращение о наличии товара', documents: 'накладная поставщика',
    inspection: 'проверка сроков годности', forecasting: 'продажи по магазинам и товарам',
    routing: 'развоз товара по магазинам', system: 'системой товарного учёта', work: 'в магазине',
  },
  ecommerce: {
    requests: 'вопрос о заказе или возврате', documents: 'акт возврата товара',
    inspection: 'проверка комплектации заказа', forecasting: 'продажи во время акций',
    routing: 'курьерская доставка заказов', system: 'платформой интернет-магазина', work: 'в интернет-магазине',
  },
  construction: {
    requests: 'заявка на материалы с объекта', documents: 'смета или акт выполненных работ',
    inspection: 'приёмка работ на объекте', forecasting: 'потребность в материалах по этапам стройки',
    routing: 'доставка материалов на объекты', system: 'системой учёта строительства', work: 'на стройке',
  },
  finance: {
    requests: 'обращение клиента по платежу', documents: 'счёт или платёжное поручение',
    inspection: 'сверка реквизитов платежа', forecasting: 'спрос на услуги по отделениям',
    routing: 'выезды представителей к клиентам', system: 'учётной системой', work: 'в финансовой службе',
  },
  education: {
    requests: 'заявка на пробное занятие', documents: 'договор на обучение',
    inspection: 'проверка выполненного задания', forecasting: 'набор слушателей по курсам',
    routing: 'подвоз учащихся', system: 'образовательной платформой', work: 'в учебном процессе',
  },
  hospitality: {
    requests: 'бронь столика или заказ на доставку', documents: 'накладная на продукты',
    inspection: 'проверка блюда перед выдачей', forecasting: 'спрос на блюда по дням недели',
    routing: 'развоз готовых заказов', system: 'системой учёта заказов', work: 'в заведении',
  },
  realEstate: {
    requests: 'заявка на показ объекта', documents: 'договор аренды',
    inspection: 'осмотр квартиры при передаче', forecasting: 'спрос на объекты по районам',
    routing: 'показы объектов за день', system: 'базой объектов', work: 'при работе с недвижимостью',
  },
  other: {
    requests: 'обращение нового клиента', documents: 'договор или акт',
    inspection: 'проверка результата работы', forecasting: 'спрос на товары или услуги',
    routing: 'поездки между точками', system: 'рабочей системой', work: 'в вашей компании',
  },
};

const opening: Record<Task, string> = {
  requests: 'Как вы обрабатывали обращение и на каком шаге возникла сложность?',
  documents: 'Что пришлось переносить или перепроверять вручную?',
  inspection: 'По каким признакам сотрудник решал, всё ли в порядке?',
  forecasting: 'Как вы составляли прогноз и где он разошёлся с реальностью?',
  routing: 'Какие ограничения оказалось сложнее всего учесть при составлении маршрута?',
};

export function sectorOpening(s: WizardSession) {
  const { industry, task } = s.projectDraft;
  if (!industry || !Object.hasOwn(sectors, industry)) return;
  const sector = sectors[industry];
  if (!task || !Object.hasOwn(opening, task)) return 'Какая работа ' + sector.work + ' отнимает больше всего времени?';
  return 'Вспомните недавний случай ' + sector.work + ' (например, ' + sector[task] + '). ' + opening[task];
}

const goals: Record<Task, string> = {
  requests: 'Какое изменение важнее для клиентов — быстрее получать ответ, не терять обращения или что-то другое?',
  documents: 'Что вы в первую очередь хотели бы улучшить в работе с документами?',
  inspection: 'Какие ошибки при проверке вам важнее всего предотвратить?',
  forecasting: 'Какие последствия неточного прогноза вы хотите сократить в первую очередь?',
  routing: 'Что важнее при планировании поездок — сократить пробег или чаще укладываться в срок?',
};

export function sectorGoal(s: WizardSession) {
  const task = s.projectDraft.task;
  return task && Object.hasOwn(goals, task) ? goals[task] : undefined;
}

export function sectorReadiness(s: WizardSession) {
  const { industry, task } = s.projectDraft;
  if (!industry || !Object.hasOwn(sectors, industry)) return;
  const { system, work } = sectors[industry];
  const examples = {
    requests: 'история обращений с отметками времени',
    documents: 'примеры документов и результаты их обработки',
    inspection: 'примеры проверок с решением сотрудника',
    forecasting: 'прошлые прогнозы и фактические показатели за те же периоды',
    routing: 'запланированные маршруты и фактические поездки',
  };
  const data = task && Object.hasOwn(examples, task) ? examples[task] : 'примеры выполненных операций';
  return {
    baselineMeasured: 'Вы уже замеряли и объём этой работы, и время сотрудника на один случай?',
    dataAvailable: 'Есть ли у вас в электронном виде ' + data + '?',
    integrationPossible: 'Можно ли связать новое решение с вашей текущей системой (например, с ' + system + ')?',
    processOwner: 'Есть ли ' + work + ' человек, который отвечает за этот процесс?',
    dataAccessAllowed: 'Есть ли у вас разрешение использовать эти данные для выбранного решения?',
  };
}
