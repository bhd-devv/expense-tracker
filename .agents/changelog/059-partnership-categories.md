# Особисті й спільні категорії партнерства

Дата 2026-12-03. [Задача](../tasks/partnership-categories-2026-12-03/README.md).

Витрати й доходи у Mini App мають каталоги «Мої», «Партнера» та «Спільні».
Підключення зберігає особисті категорії окремими. Категорії й записи
партнера доступні для читання. Кожен учасник додає до спільної категорії
власні записи, а список показує автора. Роз'єднання припиняє доступ до
записів партнера й залишає кожному його історію.

## Перевірки

| Сценарій | Результат | Доказ |
| --- | --- | --- |
| Цільовий `dotnet test -c Release` на PostgreSQL 14 | 3 пройшли | `output/partnership-categories/targeted-tests.log` |
| Повний набір .NET на PostgreSQL 14 | 87 пройшли, 4 наявні збої 401 | `output/partnership-categories/backend-tests.log` |
| Міграція зі старими категоріями, партнерством і записами | Пройшла | `output/partnership-categories/migration-upgrade.log` |
| Playwright у Chromium з локальним API і PostgreSQL | Пройшов українською й англійською на 320, 390 і 1280 px | `output/partnership-categories/browser-check.log` |
| TypeScript, ESLint і production build | Пройшли | `output/partnership-categories/frontend-*.log` |

Перевірка браузера використовувала два синтетичні акаунти. Telegram WebView
і Coolify залишаються за межами локальної перевірки.

## Випуск

Перед випуском потрібна міграція `AddPartnershipCategories`. Вона залишає
раніше скопійовані категорії особистими та зберігає ID, авторів і записи.
Порядок оновлення описано в [інструкції Coolify](../../docs/deployment.md).
