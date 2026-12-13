// Единица работы может быть точнее категории маркетплейса.
export const spreadsheet = {
  pattern: /таблиц|таблич|эксел|эксэл|excel|xlsx/i,
  plural: 'таблиц',
  single: 'одну таблицу',
  work: 'подготовку одной таблицы',
};

export function describesTables(text: string) {
  return spreadsheet.pattern.test(text)
    && (!/заяв|обращен|заказ|звон|маршрут|прогноз/i.test(text)
      || /не (?:про )?(?:заяв|обращен)|однотипн.{0,15}табли/i.test(text));
}
