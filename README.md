# AI Vector Backend

Серверная часть MVP на Next.js App Router. Общая база приложения опубликована в `main`; разработка backend ведётся в `feat/backend`. Без БД и регистрации.

Общий документ команды: [INTEGRATION.md в main](https://github.com/George-Grechishnikov/AIbussines/blob/main/INTEGRATION.md). В нём — актуальные границы модулей, помощь frontend и Core, порядок подключения и журнал изменений. Локальная копия — [INTEGRATION.md](./INTEGRATION.md).

## Локальный запуск

Рекомендуется Node.js 24 (`.nvmrc`) и npm. Используется один `package-lock.json`.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Открыть http://localhost:3000. Главная — служебная страница backend, полноценный frontend разрабатывается отдельно.

Без ключей чат работает как анкета с `mode: "guided"`. Для принудительной анкеты задайте `LLM_MODE=guided`. Анкета не извлекает цифры из произвольного текста: интерфейс должен дать пользователю редактировать карточку и отправлять обновлённый `draft`.

Для LLM заполните только серверные `YANDEX_API_KEY`, `YANDEX_FOLDER_ID`; модель по умолчанию `yandexgpt-5.1`. Никогда не используйте префикс NEXT_PUBLIC_ для секретов. `.env.local` игнорируется Git. Ключей в этом репозитории нет.

## API и контракт

Источник истины: `src/shared/contracts.ts`, скопирован без изменений из предоставленного контракта. Все маршруты — Node runtime, POST JSON, ответы не кешируются. Неизвестные поля отклоняются.

| Маршрут | Запрос | Ответ |
| --- | --- | --- |
| `/api/chat` | `ChatRequest`: `{messages, draft}` | `ChatResponse`: `{reply, draft, missing, mode}` |
| `/api/analyze` | `AnalyzeRequest`: `{input: AnalysisInput}` | `AnalyzeResponse`: `{result}` |
| `/api/passport` | тот же `{input: AnalysisInput}` | `PassportResponse`: `{passport, solutions, nextSteps}` |

Пример чата без заполненной карточки:

```bash
curl -sS http://localhost:3000/api/chat \
  -H 'Content-Type: application/json' \
  --data '{"messages":[{"role":"user","content":"Хочу улучшить обработку заявок"}],"draft":{"process":null,"monthlyVolume":null,"minutesPerItem":null,"hourlyCost":null,"budget":null,"readiness":{"baselineMeasured":null,"dataAvailable":null,"integrationPossible":null,"processOwner":null,"dataAccessAllowed":null}}}'
```

`missing` содержит пути полей, например `monthlyVolume`, `readiness.dataAccessAllowed`. `false` и `0` — известные значения. `null` от LLM не стирает заполненное поле; новое явное исправление может его обновить. Модель получает только последние 12 сообщений, системные инструкции устанавливает сервер. Не передавайте чувствительные данные.

Перед `/api/analyze` frontend должен показать карточку и получить подтверждение человека. Прогнозные `automation`, `ai`, `realizationFactor` задаются отдельно от фактов. Контракт не содержит отдельного флага подтверждения — сервер не заявляет, что может проверить действие человека.

Числа конечные, неотрицательные: объём целый до 10 млн, минуты до 1440, денежные поля до 1 млрд, доли 0..1. Название процесса 1..300 символов. Readiness — только boolean/null. История до 100 сообщений по 4000 символов, всё тело до 64 KiB.

Ошибки: `{ "error": { "code": "...", "message": "..." } }`.
400 — JSON/поля неверны, 413 — размер, 415 — Content-Type, 429 — лимит чата, 503 — Core ещё отсутствует, 500 — ошибка Core/сервера. Ошибки Yandex возвращают успешный guided-ответ, без текста ошибки провайдера и секретов.

## Интеграция AI Vector Core

**В `src/core/index.ts` пока только явный placeholder без математики.** Валидные analyze/passport возвращают `503 CORE_UNAVAILABLE`. Владелец Core должен заменить его настоящей реализацией:

```ts
export function analyze(input: AnalysisInput): AnalysisResult
```

Backend импортирует функцию напрямую из `@/core`, валидирует результат и не дублирует алгоритмы. Паспорт всегда повторно вызывает Core на актуальном input; результат клиента не принимается. При baseline/prepare паспорт отсутствует, каталог пуст, выдаются следующие шаги.

Тестовые результаты Core существуют только в `tests/backend.test.ts` через mock. Они никогда не возвращаются работающим API. ТЗ и KPI — динамический шаблон; исходная доля ошибок не выдумывается. Демо-каталог доступен только для поддерживаемого процесса заявок и стратегии внедрения, все элементы имеют `demo: true`. Печать/PDF относится к frontend через браузер.

После интеграции Core проверить обязательные сценарии DEMO_INPUT: 1000 операций → automation, 2000 → ai, 100 → baseline. До подключения ядра эти сценарии не считаются выполненными.

## YandexGPT

Один серверный запрос на ход, без стриминга и повторов, таймаут 12 секунд, структурированный ответ `{reply, patch}`. Сначала JSON Schema, затем независимая строгая проверка Zod. `YANDEX_RESPONSE_FORMAT=json_object` можно задать для модели без поддержки JSON Schema; валидация Zod сохраняется. Любой сбой, отказ, обрезанный или некорректный ответ переводит ход в guided.

Отмена входящего запроса /api/chat передаётся в fetch к Yandex. Уже отменённый запрос не запускает обращение к провайдеру; после завершения снимается обработчик отмены и очищается таймер.

Запрос: фиксированный адрес `https://ai.api.cloud.yandex.net/v1/chat/completions`, Api-Key и OpenAI-Project из env. Адрес нельзя подменить через клиентский запрос. Экономику, ROI и стратегию модель не рассчитывает.

Формат проверен по [документации структурированных ответов](https://aistudio.yandex.ru/ru/docs/ai-studio/operations/generation/completions-structured) и [списку моделей](https://aistudio.yandex.ru/ru/docs/ai-studio/concepts/generation/models). **Живой вызов с реальным ключом не проверен.**

Когда ключи будут настроены в `.env.local`, задайте `LLM_MODE=auto`, перезапустите `npm run dev`, затем в другом терминале выполните `npm run check:llm`. Для другого локального порта: `LLM_CHECK_BASE_URL=http://127.0.0.1:3130 npm run check:llm`. Команда делает один диагностический запрос, проверяет mode=llm, извлечение явных 1000 операций и сохранение неизвестных цифр/readiness как null. Без ключей она завершится с NOT VERIFIED до сетевого запроса; guided не считается успешной проверкой провайдера. Секреты и диалог не печатаются. `npm run check:llm -- --help` показывает инструкцию без запроса. Для CI остаётся обычный smoke без реальных ключей.

## Проверки

```bash
npm test
npm run typecheck
npm run lint
npm run build
npm start
```

После запуска сервера в другом терминале: `npm run smoke`. Для другого локального порта задайте `SMOKE_BASE_URL=http://127.0.0.1:3130`. Проверка не расходует запрос к LLM: стартует с пустой историей и проверяет режим анкеты, невалидные данные и интеграционные ответы Core.

`tests/backend.test.ts` проверяет backend и границы с mock Core/LLM. `tests/core-api.integration.test.ts` вызывает настоящее ядро через Route Handlers и проверяет согласованные сценарии 1000 → 2000 → 100, смену паспорта и отсутствие ТЗ при неподготовленности. Пока стоит placeholder Core, пять приёмочных проверок явно пропущены; после замены ядра они включатся автоматически. Зелёная проверка backend до интеграции Core не означает готовность экономического сценария.

Примеры всех трёх запросов для frontend находятся в `docs/api-examples.http` (можно использовать в REST Client). Прогнозные числа в примерах — только демонстрационные допущения.

Для подключения интерфейса есть готовый клиент `@/shared/api-client`: `apiClient.chat({messages, draft})`, `apiClient.analyze({input})`, `apiClient.passport({input})`. Все методы принимают вторым аргументом `{signal}` для отмены устаревшего запроса. По умолчанию запрос идёт в тот же origin, общий таймаут — 15 секунд, автоматических повторов нет. `ApiClientError` содержит code, status, message и retryAfterSeconds; пользовательская отмена возвращает AbortError. Настройка адреса и таймаута — через createApiClient. Этот модуль не импортирует серверный код и не содержит env или секретов. Подробнее: [docs/frontend-api-client.md](./docs/frontend-api-client.md).

Workflow `.github/workflows/backend.yml` запускает установку по lockfile, lint, TypeScript, тесты, production build и HTTP smoke без секретов при push в main/feat/backend и в pull requests. Настоящий Yandex проверяется отдельно с серверными env.

## Последующий запуск на сервере

По уточнению пользователя сейчас работаем локально. Для будущего VPS подготовлен пример Nginx в `deploy/nginx.conf.example`. Сборка запускается через `npm start` с установленными зависимостями.

На сервере передайте env через окружение процесса/секреты хостинга. Соберите `npm ci && npm run build`, запустите `npm start -- --hostname 127.0.0.1`. Next должен слушать только `127.0.0.1:3000` за Nginx и HTTPS. Не публикуйте Node-порт напрямую.

Лимит чата — 20 запросов за 60 секунд в памяти процесса, до 1024 IP-корзин с TTL. По умолчанию общий лимит, произвольные X-Forwarded-For/X-Real-IP игнорируются. `TRUST_PROXY=true` допустим только при закрытом Node-порте и прокси, перезаписывающем X-Real-IP. При нескольких процессах лимит независимый; общий лимит нужно настроить на прокси. CORS не открыт. Тела диалогов, секреты и ошибки провайдера не логируются приложением.

## Перенос работы

Прочитайте `HANDOFF.md`. Исходники и документ передачи сохраняются в переносимый архив отдельно от node_modules, .next и секретов.
