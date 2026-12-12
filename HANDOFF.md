# Расса ai · AI Vector · 12 декабря 2026

Рабочая ветка George — feat/backend. Общая версия в [main](https://github.com/George-Grechishnikov/AIbussines). Интегрированы фронт 8e6e288 и Core 23fdb79. Автор Core отвечает за математику. Контракты и справочники лежат в src/shared. Подробности и история есть в INTEGRATION.md.

## Перенос

Распакуйте ZIP либо выполните `git clone -b feat/backend AI-Vector-Backend.bundle AIbussines`. Для продолжения через GitHub после клонирования bundle выполните `git remote set-url origin https://github.com/George-Grechishnikov/AIbussines.git` и `git fetch origin`.

В каталоге проекта используйте Node 24, `npm ci`, затем `LLM_MODE=guided npm run dev`. Откройте http://localhost:3000/diagnostic?demo=1. В другом терминале выполните `npm run smoke`. Проверки перед коммитом — `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

## Что проверено

132 теста локально. HTTP и браузер подтверждают выбор автоматизации для 1000 заявок, ИИ для 2000, сохранения процесса для 100. На последнем сценарии ТЗ отсутствует. Для подбора включите требования в карточке, подтвердите профиль и откройте паспорт. Сессия хранится в текущей вкладке. Исполнители демонстрационные.

Визуальная часть — src/app/landing.css, page.tsx, src/components/decision-art.tsx, project-requirements.tsx и project-passport.tsx. Для следующей итерации есть проектный навык $rassa-design.

## Что осталось

Проверить живые YandexGPT и GigaChat отдельно через npm run check:llm в режиме auto, используя .env.example и локальные серверные переменные. В архиве нет ключей. Проверить печать PDF и мобильный ввод длинных профилей. Публичный деплой отложен, БД и реальная регистрация не требуются.
