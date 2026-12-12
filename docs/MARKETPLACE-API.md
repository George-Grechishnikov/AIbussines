# Серверный контракт маркетплейса «Росы»

Черновик API v1 для подключения кабинетов. Оба кабинета работают на одном origin и используют общую серверную сессию. Типы ответов и тел запросов лежат в `src/shared/marketplace.ts`, исходные параметры Core в `src/shared/contracts.ts` и `src/shared/matching.ts`.

## Запуск

1. Создать PostgreSQL-базу для Росы и настроить `DATABASE_URL` в `.env.local`.
2. Выполнить `npm run db:migrate`. Миграции применяются один раз, в транзакции.
3. Указать `ROSA_APP_ORIGIN`, соответствующий адресу браузера, например `http://127.0.0.1:3130`. Для сервера с внешним адресом нужен HTTPS.
4. В GitHub OAuth App указать callback `<ROSA_APP_ORIGIN>/api/auth/github/callback`. Записать `GITHUB_CLIENT_ID` и `GITHUB_CLIENT_SECRET` в серверное окружение. Для локального запуска и production обычно используются разные OAuth App из-за адреса возврата.
5. Прописать числовые ID аккаунтов GitHub модераторов в `MARKETPLACE_MODERATOR_IDS` через запятую. Учитывается ID, полученный в GitHub при входе.
6. Запустить `npm run dev -- --hostname 127.0.0.1 --port 3130`. Первую настройку удобно проверить браузером через `/api/auth/github`.

### Вход и выход

| Метод | Путь | Результат |
| --- | --- | --- |
| GET | `/api/auth/github` | Начать вход навигацией браузера. GitHub возвращает пользователя на callback |
| GET | `/api/auth/session` | `{ user: { id, githubLogin, moderator } }` или `{ user: null }` |
| DELETE | `/api/auth/session` | Отозвать текущую сессию, ответ 204 |

При входе опциональный `returnTo` принимает `/developer` или `/entrepreneur`. Эти маршруты предназначены для будущих интерфейсов. До их появления используется адрес по умолчанию `/api/auth/session`.

Вход использует OAuth state и PKCE. Токен GitHub нужен только для запроса профиля на стороне сервера. Сама сессия живёт семь дней, хранится в HttpOnly cookie и завершается по DELETE. Запросы изменения состояния принимаются с заголовком `Origin`, совпадающим с `ROSA_APP_ORIGIN`. Браузер выставляет этот заголовок при same-origin запросах. Для curl укажите его явно. Для JSON-запросов нужен `Content-Type: application/json`. OAuth callback обрабатывается отдельно.

## Для кабинета предпринимателя

**После подтверждения пользователем версии исходных данных** вызвать `POST /api/marketplace/passports` с телом `{ input: AnalysisInput, project: ProjectProfile }`. `project` — требования к разработчику, включая отрасль, задачу, KPI и необходимые интеграции. Сохраните возвращённый `passportId` рядом со своей версией проекта.

Ответ 201 содержит `{ passportId, passport, recommendation, rulesVersion }`. Сервер пересчитывает экономику через Core, фиксирует стратегию, расчётный месячный эффект и входные данные. Если рекомендация не предполагает пилот, ответ 422 с `PILOT_NOT_RECOMMENDED`. Пересчёт по изменённым вводным создаёт новый `passportId`.

**Получить список** — `GET /api/marketplace/passports/{passportId}/matches`. Только создатель снапшота имеет доступ по его ID. Сервер применяет требования паспорта к актуальным опубликованным анкетам. У ответа `catalog: "marketplace"`, до трёх `matches`, поля `suggestedFormat`, `complexity` и поясняющие `reasons`. Карточка содержит стабильный ID исполнителя, имя, формат, заявленную цену, срок, прогноз с учётом цены, баллы и `verification: "verified_relevant" | "self_reported"`. Пустой каталог отдаёт 200 и пустой список.

Кабинет предпринимателя владеет своим проектом и связью с `passportId`. Маркетплейс владеет снимком подтверждённых данных и подбором. Контакт, отправка проекта исполнителю и приём коммерческих предложений — следующий этап. Существующий `POST /api/passport` продолжает давать демо-паспорт. Для реального каталога кабинет вызывает новые маршруты.

Пример вызова из кабинета после подтверждения пользователем. Контракты `CreateMarketplacePassport`, `MarketplacePassportResponse` и `MarketplaceMatchesResponse` импортируются из `@/shared/marketplace`.

```ts
async function getCandidates(data: CreateMarketplacePassport): Promise<MarketplaceMatchesResponse> {
  const snapshot = await fetch("/api/marketplace/passports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!snapshot.ok) throw await snapshot.json();
  const { passportId } = await snapshot.json() as MarketplacePassportResponse;
  const shortlist = await fetch(`/api/marketplace/passports/${passportId}/matches`);
  if (!shortlist.ok) throw await shortlist.json();
  return shortlist.json();
}
```

В рабочем интерфейсе сохраняйте полученный ID вместе с версией проекта. Повторное открытие списка обращается сразу к маршруту подбора. После изменения подтверждённых данных сохраните новый снимок.

## Для кабинета разработчика

| Метод | Путь | Тело и результат |
| --- | --- | --- |
| GET | `/api/marketplace/profile` | `{ profile }`, до создания профиль равен null |
| PUT | `/api/marketplace/profile` | `{ details: DeveloperProfile, revision: null \| number }`. При создании null, при обновлении текущая ревизия. Возвращает `{ profile }` |
| POST | `/api/marketplace/profile` | `{ action: "submit" \| "pause", revision }`, возвращает `{ profile }` |
| GET | `/api/marketplace/cases` | `{ cases: CaseRecord[] }`, только кейсы текущего пользователя |
| POST | `/api/marketplace/cases` | `DeveloperCase`, возвращает `{ case }` со статусом 201 |
| PUT | `/api/marketplace/cases` | `{ id, revision, details: DeveloperCase }`, возвращает `{ case }` |
| PATCH | `/api/marketplace/cases` | `{ id, revision, action: "submit" \| "withdraw" }`, возвращает `{ case }` |

Новый профиль и кейс получают статус `draft`. После отправки статус `pending`. Модератор публикует профиль (`published`), одобряет кейс (`approved`) или отклоняет с комментарием (`rejected`). Исполнитель может поставить профиль на паузу (`paused`) и отозвать кейс. Правка профиля возвращает его в черновик, правка кейса отзывает его отметки проверки до нового решения. Сервер проверяет владельца и ревизию каждой изменяемой записи.

Кейс содержит роль и вклад, ссылки на портфолио, публичный репозиторий или PR и опциональный замер KPI. Указывайте только материалы, которые разрешено показывать модератору. Ссылки и вклад из кейсов доступны владельцу и модератору. При подборе передаются только признаки подтверждения и показатели.

## Для модератора

- `GET /api/marketplace/moderation` возвращает до 100 старейших ожидающих профилей и до 100 кейсов.
- `POST /api/marketplace/moderation/github` с телом `{ caseId, linkIndex }` сверяет с подключённым аккаунтом автора публичного PR или владельца репозитория по ссылке из ожидающего кейса. Метаданные PR включают статус слияния. Для портфолио, закрытого или командного проекта доступны ручные свидетельства.
- `POST /api/marketplace/moderation` принимает `ReviewRequest`. Модератор указывает актуальную ревизию. Для кейса флаги `experienceVerified` и `kpiVerified` выставляются отдельно. Отметка KPI требует подтверждённого вклада и заполненного замера. При отказе обязателен комментарий. Модератор не может проверять свою заявку. Проверка GitHub сама по себе статусы не меняет.

## Ошибки

Ответы имеют форму `{ error: { code, message } }`. Обрабатывайте 401 как предложение войти, 403 как недостаток прав или недопустимый origin, 404 как недоступную запись, 409 `REVISION_CONFLICT` как повод перечитать запись, 422 как отказ Core от пилота или неподходящий тип ссылки, 503 как недоступную конфигурацию. При 5xx покажите возможность повторить. Существующий чат и демо работают без конфигурации маркетплейса.


Для интеграционной проверки создайте отдельную тестовую базу, выполните миграции и запустите `MARKETPLACE_TEST_DATABASE_URL=<url> npm test`. Тест выполняет запросы к PostgreSQL, а OAuth и GitHub API имитирует локально. Он проверяет вход, публикацию, проверку кейса, изоляцию аккаунтов и приоритет проверенного опыта.
