# Подключение frontend к backend

Готовый транспорт: `src/shared/api-client.ts`. Его можно импортировать в клиентские компоненты. Он использует общий контракт, а не копии типов; не содержит бизнес-формул, серверных импортов и переменных окружения. Обязательное подтверждение карточки перед анализом остаётся действием интерфейса.

Для карточки доступны общие подписи и единицы измерения из `@/shared/diagnostic-fields`: DIAGNOSTIC_FIELDS, READINESS_OPTIONS, getDiagnosticFieldLabel. Например, `missing.map(getDiagnosticFieldLabel)` превращает пути missing в русские названия. Функция также понимает короткие readiness-ключи Core. READINESS_OPTIONS содержит настоящие null/true/false — не заменять неизвестный ответ значением false. Вопросы серверной анкеты берутся из того же файла; контракт и финансовые расчёты не меняются.

## Основные вызовы

```ts
import { apiClient, ApiClientError } from '@/shared/api-client';
import type { ChatRequest, AnalysisInput } from '@/shared/contracts';

export async function sendDiagnostic(request: ChatRequest) {
  const response = await apiClient.chat(request);
  // response: reply, draft, missing, mode. Guided — успешный ответ, не ошибка.
  return response;
}

export async function analyzeConfirmedInput(input: AnalysisInput, signal: AbortSignal) {
  try {
    return await apiClient.analyze({ input }, { signal });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return null;
    if (error instanceof ApiClientError && error.code === 'CORE_UNAVAILABLE') {
      // Показать заглушку доступности ядра, сохранив введённую карточку.
      return null;
    }
    throw error; // Обработать ошибку и снять loading в вызывающем компоненте.
  }
}

export async function generateCurrentPassport(input: AnalysisInput, signal: AbortSignal) {
  return apiClient.passport({ input }, { signal });
}
```

Перед запуском нового запроса симулятора отменить предыдущий AbortController. Передать signal нового контроллера в analyze. При уходе со страницы также вызвать abort. Не показывать AbortError как сбой сервера. Для дополнительной защиты от гонок применять только ответ последнего актуального запроса. Состояние loading снимать в finally.

Для ручной анкеты вызвать `apiClient.chat({messages: [], draft})` после редактирования карточки. Сервер вернёт missing и следующий вопрос без LLM. Перед анализом frontend отдельно собирает прогнозные допущения и получает подтверждение фактов от человека.

## Ошибки и повторы

| code / ошибка | Что делать в интерфейсе |
| --- | --- |
| INVALID_REQUEST | Исправить значения карточки/допущений, не сбрасывая введённое |
| CORE_UNAVAILABLE | Диагностика работает, расчётное ядро ещё не подключено |
| RATE_LIMITED | Использовать retryAfterSeconds для паузы; повторы автоматически не запускаются |
| TIMEOUT | Предложить пользователю повторить запрос; старый fetch отменён |
| NETWORK_ERROR | Показать отсутствие связи с сервером |
| INVALID_RESPONSE | Сервер/прокси вернул некорректный JSON или оболочку |
| AbortError | Тихая отмена при новом запросе или уходе со страницы |

Любая ошибка HTTP превращается в ApiClientError с status. Транспорт не возвращает HTML ошибки прокси как текст пользователю. Ответы приложения валидируются Zod на сервере; этот тонкий клиент не дублирует полные схемы ответа. Не добавлять автоматический retry чата: он может повторно вызвать платный запрос к LLM.

## Адрес и таймаут

Обычно `apiClient` использует относительные `/api/...` и не требует настройки. Для отдельного адреса при интеграционном тестировании:

```ts
import { createApiClient } from '@/shared/api-client';

const api = createApiClient({
  baseUrl: 'http://localhost:3000',
  timeoutMs: 15000,
});
```

В браузере предпочтителен тот же origin: CORS сервером не открыт. Таймаут включает получение тела ответа. Ключи Yandex в этот клиент не передаются — их использует только backend.
