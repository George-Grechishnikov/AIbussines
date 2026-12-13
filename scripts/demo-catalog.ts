import type { DeveloperCase, DeveloperProfile } from '../src/shared/marketplace';
import type { Industry, Task, Target } from '../src/shared/matching';

type Verification = 'free' | 'experience' | 'kpi';

function project(title: string, industry: Industry, task: Task, metric: Target['metric'],
  percent: number, contribution: string, verification: Verification) {
  const details: DeveloperCase = {
    title, industry, task, contribution, result: { metric, percent },
    evidenceUrls: ['https://example.invalid/demo/' + industry + '/' + task],
  };
  return { details, experience: verification !== 'free', kpi: verification === 'kpi' };
}

// Номера закреплены за владельцами, порядок кейсов внутри профиля задаёт их постоянные ID.
function developer(number: number, name: string, format: DeveloperProfile['format'],
  availablePeople: number, setupPrice: number, deliveryDays: number, summary: string,
  skills: string[], integrations: string[], cases: ReturnType<typeof project>[]) {
  const profile: DeveloperProfile = {
    name: 'Демо · ' + name, summary: 'Вымышленный пример. ' + summary,
    format, availablePeople, setupPrice, deliveryDays, support: true, strategies: ['ai', 'automation'],
    tasks: [...new Set(cases.map(item => item.details.task))], skills, integrations,
  };
  return { owner: '405ca441-ef4c-4bd0-a312-' + String(number).padStart(12, '0'), profile, cases };
}

export const fixtures = [
  developer(1, 'Линия ответа', 'studio', 6, 94000, 25, 'Настраиваем приём обращений и их маршрутизацию в CRM.',
    ['CRM', 'NLP', 'Python'], ['CRM', '1C', 'Битрикс24'], [
      project('Заявки сети магазинов', 'retail', 'requests', 'timeReduction', 52,
        'Объединили заявки из трёх филиалов и назначили ответственных по зоне доставки.', 'kpi'),
      project('Запись пациентов на приём', 'medicine', 'requests', 'automationRate', 68,
        'Связали форму записи с расписанием клиники и автоматизировали подтверждение визитов.', 'kpi'),
    ]),
  developer(2, 'Окно заявок', 'team', 3, 63000, 20, 'Объединяем обращения из магазина и мессенджеров.',
    ['CRM', 'Python'], ['CRM', 'Telegram'], [
      project('Единая очередь заказов', 'ecommerce', 'requests', 'timeReduction', 48,
        'Объединили обращения по номеру заказа и убрали дубли из чатов.', 'experience'),
    ]),
  developer(3, 'Мастер форм', 'individual', 1, 28000, 14, 'Автоматизирую подготовку актов и договоров по данным из CRM.',
    ['CRM', 'Python'], ['CRM', 'Telegram'], [
      project('Договор аренды квартиры', 'realEstate', 'documents', 'timeReduction', 32,
        'Настроил перенос сведений об объекте и арендаторе из CRM в договор аренды.', 'free'),
      project('Акты выполненных работ', 'construction', 'documents', 'timeReduction', 39,
        'Подставил реквизиты подрядчика и объёмы работ из сметы в шаблон акта.', 'free'),
    ]),
  developer(4, 'Документ плюс', 'integrator', 9, 119000, 38, 'Распознаём счета и передаём документы в учётные системы.',
    ['OCR', 'CRM', 'Python'], ['1C', 'CRM', 'ERP'], [
      project('Сверка счетов', 'finance', 'documents', 'errorRate', 1.4,
        'Внедрили сверку сумм и реквизитов перед оплатой счетов.', 'kpi'),
      project('Направления в лабораторию', 'medicine', 'documents', 'timeReduction', 56,
        'Настроили распознавание кодов исследований с обязательной проверкой оператором.', 'kpi'),
      project('Заявки на лизинг', 'finance', 'requests', 'timeReduction', 44,
        'Автоматически проверяем комплектность заявки и возвращаем список недостающих документов.', 'kpi'),
    ]),
  developer(5, 'Сортировка урожая', 'studio', 5, 135000, 60, 'Контролируем качество продукции на сортировочных линиях.',
    ['Vision', 'ML'], ['Cameras', 'ERP'], [
      project('Сортировка яблок', 'agriculture', 'inspection', 'defectRecall', 97,
        'Обучили модель находить дефекты кожуры на снимках с конвейера.', 'kpi'),
      project('Приём партий на элеватор', 'agriculture', 'requests', 'timeReduction', 49,
        'Распределили заявки фермеров по свободным окнам разгрузки.', 'kpi'),
    ]),
  developer(6, 'План запасов', 'team', 4, 85000, 29, 'Прогнозируем спрос по истории продаж и остаткам.',
    ['ML', 'Python'], ['1C', 'ERP'], [
      project('Пополнение полок', 'retail', 'forecasting', 'forecastError', 9,
        'Построили прогноз спроса с учётом скидок и дней недели.', 'kpi'),
    ]),
  developer(7, 'Карта доставки', 'integrator', 8, 118000, 32, 'Планируем рейсы по адресам и временным окнам.',
    ['GIS', 'Python'], ['ERP', 'GPS'], [
      project('Развоз по торговым точкам', 'logistics', 'routing', 'mileageReduction', 17,
        'Сгруппировали заказы по вместимости машин и окнам приёмки.', 'kpi'),
      project('Заявки на перевозку', 'logistics', 'requests', 'timeReduction', 53,
        'Извлекли адреса и вес из писем и создали карточки рейсов.', 'kpi'),
    ]),
  developer(8, 'Цех контроля', 'team', 4, 98000, 42, 'Находим дефекты изделий по снимкам с конвейера.',
    ['Vision', 'ML'], ['Cameras'], [
      project('Контроль сварных швов', 'manufacturing', 'inspection', 'defectRecall', 94,
        'Настроили выделение подозрительных участков для проверки технологом.', 'kpi'),
      project('Заявки на ремонт станков', 'manufacturing', 'requests', 'timeReduction', 41,
        'Разделили заявки по типу оборудования и передали их дежурным инженерам.', 'experience'),
    ]),
  developer(9, 'Ирина Волкова', 'individual', 1, 56000, 18, 'Автоматизирую работу агентств недвижимости.',
    ['CRM', 'Python'], ['CRM', 'Битрикс24'], [
      project('Подбор квартир по заявкам', 'realEstate', 'requests', 'timeReduction', 58,
        'Выделила бюджет и район из входящих сообщений и связала заявки с базой объектов.', 'kpi'),
      project('Проверка договоров аренды', 'realEstate', 'documents', 'timeReduction', 47,
        'Сопоставила адрес и срок договора с карточкой объекта.', 'kpi'),
    ]),
  developer(10, 'Олег Миронов', 'individual', 1, 39000, 12, 'Помогаю школам и учебным центрам вести запись.',
    ['Python', 'CRM'], ['Telegram', 'CRM'], [
      project('Запись на пробный урок', 'education', 'requests', 'timeReduction', 36,
        'Связал заявку родителя с доступными группами и отправкой напоминаний.', 'free'),
      project('Запись на обследования', 'medicine', 'requests', 'timeReduction', 35,
        'Настроил распределение заявок по филиалам и доступным кабинетам.', 'free'),
    ]),
  developer(11, 'Мария Крылова', 'individual', 1, 46000, 16, 'Автоматизирую работу кафе и служб доставки.',
    ['Python', 'ML'], ['1C', 'Telegram'], [
      project('Бронирование столов', 'hospitality', 'requests', 'automationRate', 61,
        'Связала онлайн-заявки с планом зала и календарём бронирований.', 'free'),
      project('Заготовки к обеду', 'hospitality', 'forecasting', 'forecastError', 13,
        'Рассчитала план заготовок по истории чеков и календарю праздников.', 'free'),
    ]),
  developer(12, 'Павел Денисов', 'individual', 1, 49000, 19, 'Настраиваю документооборот для строительных бригад.',
    ['CRM', 'OCR'], ['1C', 'CRM'], [
      project('Вызов замерщика', 'construction', 'requests', 'timeReduction', 42,
        'Настроил подбор бригады по адресу объекта и свободной смене.', 'free'),
      project('Приёмка материалов', 'construction', 'documents', 'errorRate', 2,
        'Настроил сравнение позиций накладных со сметой объекта.', 'free'),
    ]),
];
