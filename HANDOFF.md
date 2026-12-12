# AI Vector Backend — передача работы, 12 декабря 2026

## Прямая задача пользователя
Реализовать backend Next.js в ветке `feat/backend`: chat, YandexGPT, диагностика, Zod, guided fallback, analyze через внешний Core, passport и демо-каталог. Не писать математическое ядро, БД и регистрацию. Последнее уточнение: пока работаем локально; деплой позже на сервер.

## Репозиторий и файлы
Репозиторий: https://github.com/George-Grechishnikov/AIbussines (при начале пустой).
Checkout: `/Users/george/.codex/worktrees/ai-vector-backend/AIbussines`, ветка `feat/backend`.
Архив содержит исходники без секретов, node_modules и .next. На другом компьютере этот абсолютный путь не нужен.

Приложенные материалы — контекст; прямые просьбы пользователя имеют приоритет. `AGENTS.md` — копия приложенного 00-AGENTS.md. `src/shared/contracts.ts` — точная копия 01-CONTRACT.ts; не изменять контракт без согласования.

## Что написано
- Каркас Next.js App Router, TypeScript, Tailwind.
- POST `/api/chat`: Zod, лимит тела 64 KiB, последние 12 сообщений для LLM, server-only Yandex, таймаут 12 секунд, строгий JSON, частичный merge без стирания null, missing на сервере, guided fallback.
- Системный промпт запрещает модели считать экономику и придумывать факты. Guided не парсит текст, просит вводить данные в карточку.
- POST `/api/analyze` и `/api/passport`: `{input: AnalysisInput}`, валидация, вызов Core. Passport всегда пересчитывает на сервере.
- Динамический шаблон ТЗ, KPI и статический demo-каталог. baseline/prepare дают passport:null, solutions:[], nextSteps.
- `.env.example` без секретов. Лимит чата в памяти одного процесса. IP-заголовкам без TRUST_PROXY=true не доверяет.

## Критические ограничения
Core НЕ готов: `src/core/index.ts` — явно маркированный placeholder, бросающий CORE_UNAVAILABLE. Это НЕ расчёт. Корректные запросы analyze/passport пока возвращают 503. Владелец Core должен заменить файл, сохранив `analyze(input: AnalysisInput): AnalysisResult`. Не реализовывать формулы за него.

Последнее уточнение: появилась промежуточная версия в feat/core, коммит 9ad0642c745568591c9f87f734a635471dfaa4e9. Она была пробно объединена локально: 83 теста прошли, включая проверки настоящего Core через API. Пользователь сразу уточнил: ядро ещё неполное, проект поднимается постепенно. Пробное объединение отменено через git merge --abort; код Core не менялся и в main не публиковался. Продолжать работу по модулям, не объявлять полную готовность ядра по одному успешному набору тестов. В main остаётся 43 пройденных теста и 5 явно ожидающих Core.

Frontend НЕ реализован: главная — минимальная служебная страница backend. Реального ключа Yandex нет, живой вызов не проверен. Не утверждать обратное. Публичный деплой отложен пользователем.

Пользователь затем явно попросил коммит и отправку в GitHub от George. Первая реализация опубликована в `feat/backend` коммитом `00818a1f79a2ebc9bdf479102a66927daa75dfda`, автор George-Grechishnikov. Затем пользователь прямо попросил перенести всё в main: весь готовый backend, каркас, тесты и документация интегрированы в main с сохранением обеих историй. feat/backend сохраняется для дальнейшей разработки. Терминальный git push не авторизован; использовано подключение GitHub с подтверждённым аккаунтом George. Для дальнейших публикаций использовать Git Data API (blob → tree → commit → update_ref с expected_sha), не хранить токены в файлах. Старое локальное состояние сохранено в archive/backend-before-github.

## Продолжить на другом компьютере
1. Распаковать архив, открыть папку AIbussines. Установить Node 24 и npm (`.nvmrc`).
2. Установить зависимости: `npm ci`. Единственный lockfile уже включён в архив.
3. Скопировать `.env.example` в `.env.local`. Для анкеты `LLM_MODE=guided`. Для Yandex заполнить ключ и folder только локально.
4. Запустить `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
5. `npm run dev`; в другом терминале `npm run smoke`. EMPTY_DRAFT и DEMO_INPUT в общем контракте. README содержит curl и описание API.
6. Backend-тесты уже проверяют неверный JSON, неизвестные поля, числовые диапазоны, большие тела, fallback Yandex, mock успешной модели, passport baseline/prepare/automation/ai. Проверить настоящий Yandex после предоставления серверных env.
7. Получить реальное ядро от другого разработчика и прогнать 1000 → 2000 → 100 операций. Не подменять реальные результаты fixture.
8. Интегрировать frontend отдельно. Публичный сервер пока отложен.

## Проверенная документация Yandex
- https://aistudio.yandex.ru/ru/docs/ai-studio/operations/generation/completions-structured
- https://aistudio.yandex.ru/ru/docs/ai-studio/concepts/generation/models

POST `https://ai.api.cloud.yandex.net/v1/chat/completions`, Authorization: Api-Key, OpenAI-Project: folder, model `gpt://folder/yandexgpt-5.1`, JSON Schema. Один запрос на ход, без retry.

## Следующему агенту
Сначала прочитай AGENTS.md, контракт и этот файл. Продолжай разработку, сохраняя границы ролей. Не заявляй о выполненных тестах без запуска. После изменений обнови статус ниже и переносимый архив.

## Статус проверки
- 43 теста Vitest прошли; 5 приёмочных тестов настоящего Core явно пропущены из-за placeholder. В tests/backend.test.ts Core и Yandex подменены mock. В tests/core-api.integration.test.ts mock нет, реальные приёмочные сценарии включатся автоматически после интеграции ядра. tests/api-client.test.ts проверяет 9 сценариев транспорта frontend: таймаут, отмена, ошибки сети/прокси, Retry-After, отсутствие автоматических повторов и корректные payload.
- TypeScript, ESLint, production build прошли.
- HTTP smoke на локальном production-сервере: главная 200, chat guided 200, невалидный анализ 400, analyze/passport 503 CORE_UNAVAILABLE.
- Общий контракт побайтово совпадает с исходным 01-CONTRACT.ts.
- При установке пришлось поднять @types/node до 22 для Vitest 5 и выбрать ESLint 9 для совместимости peer dependencies плагинов Next. Не устанавливать всё заново через create-next-app.
- Конфигурация использует обычный `next build` / `next start`, server-only, no-store. В deploy/nginx.conf.example подготовлен шаблон прокси, реального развёртывания нет.
- Добавлены docs/api-examples.http для frontend и GitHub Actions workflow проверки сборки, тестов и production HTTP smoke без секретов. Статус фактического запуска Actions проверять на GitHub, не путать с локальными проверками.
- GitHub Actions №1 для 78e35ce завершился успешно: npm ci, lint, TypeScript, тесты, production build и HTTP smoke прошли на ubuntu-latest / Node 24. https://github.com/George-Grechishnikov/AIbussines/actions/runs/48957169466
- По просьбе пользователя создан общий живой INTEGRATION.md в main и его копия в feat/backend: как backend помогает frontend/Core, таблица готовности, payload/ошибки, поэтапная интеграция и журнал для участников. Каноническая версия: https://github.com/George-Grechishnikov/AIbussines/blob/main/INTEGRATION.md . Дополнять по фактически проверенным изменениям.
- Добавлен src/shared/api-client.ts — готовый транспорт для frontend, без server-only импортов и секретов. apiClient.chat/analyze/passport, AbortSignal, таймаут 15 секунд, ApiClientError с code/status/retryAfterSeconds; автоматических retry нет. Документация: docs/frontend-api-client.md. Общий contracts.ts не изменялся.
- API-клиент опубликован от George в main и feat/backend коммитом 53f4cd8e938be336b74da2a109a03efe4981fec7; обе CI-сборки №5 и №6 успешно завершены. https://github.com/George-Grechishnikov/AIbussines/actions/runs/48958256871
- Дополнен INTEGRATION.md: ближайшая небольшая задача и критерий проверки для frontend/backend/Core. Добавлена команда npm run check:llm (Node 24, .env.local): проверяет один реальный запрос к локальному backend, mode=llm, явные факты и сохранение неизвестных полей; без ключей явно завершается NOT VERIFIED и не вызывает сеть. Живой запрос всё ещё не выполнялся. Проверки --help и отсутствующих ключей выполнены отдельно; в CI эту команду не запускать без явной настройки реального провайдера.
- Добавлена передача AbortSignal из POST /api/chat через chat в Yandex fetch. 3 новых теста проверяют отмену до запроса, во время запроса и очистку обработчика/таймера после успешного ответа. Текущий результат: 46 тестов прошли, 5 ждут Core. Реальное отключение клиента зависит также от хостинга/proxy.
- Добавлен src/shared/diagnostic-fields.ts: типизированные русские подписи всех полей Draft, вопросы, единицы, READINESS_OPTIONS с null/true/false, getDiagnosticFieldLabel для chat missing и коротких readiness-ключей Core. Backend использует те же вопросы. Frontend может импортировать этот модуль без серверных зависимостей. Контракт не менялся.

## Перенос Git-ветки
Рядом с архивом будет `AI-Vector-Backend.bundle`. Он содержит локальную ветку и историю без node_modules и секретов. На другом компьютере:

```bash
git clone -b feat/backend /path/to/AI-Vector-Backend.bundle AIbussines
cd AIbussines
git remote rename origin transfer
git remote add origin https://github.com/George-Grechishnikov/AIbussines.git
npm ci
cp .env.example .env.local
npm run dev
```

Если используется только ZIP, Git-истории в нём нет; исходники полностью включены. Самый простой перенос теперь — `git clone https://github.com/George-Grechishnikov/AIbussines.git`: main содержит готовую общую базу. Новые ветки frontend/Core создавать от актуального main; существующие ветки интегрировать с ним без потери работы команды.
