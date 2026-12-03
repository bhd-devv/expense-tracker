# Підписи полів у параметрах

Дата 2026-12-03.

## Результат

У параметрах трекера витрат прибрано видимі назви груп «Вигляд», «Валюта й
час» та «Введення витрат». Підписи полів видимі, назви груп доступні читачам
екрана.

## Перевірки

| Команда або сценарій | Результат | Межі / доказ |
| --- | --- | --- |
| `npm run typecheck`, Prettier та ESLint для змінених файлів | Пройшли | Frontend |
| Chrome через Playwright | Пройшов | 320, 360, 390, 430 і 1280 px, uk/en, тестові API-відповіді, `output/playwright/settings-group-labels/` |
| `python3 scripts/check_docs.py --check` і `git diff --check` | Пройшли | Документація і формат diff |

Telegram WebView, production build, PostgreSQL і Coolify не перевіряли.

## Розгортання

Для випуску достатньо оновити frontend.
