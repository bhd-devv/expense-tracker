# Шаховий вебзастосунок і аналіз через Sub2API

Дата 2026-12-07.

## Результат

Окремий вебзастосунок `/chess` встановлюється з власною іконкою й доступний
через Telegram-бота. Імпорт PGN створює приватний запис і показує дошку
з позиціями до та після кожного ходу. Фоновий аналіз через Sub2API
`gpt-6.2-sol` додає огляд, вправи, пояснення і легальну рекомендацію
для кожного напівходу. Помилка аналізу зберігається з партією та допускає
явний повтор.

## Перевірки

| Команда або сценарій | Результат | Межі |
| --- | --- | --- |
| `dotnet restore src/backend/ExpenseTracker.slnx --locked-mode` | passed | Обидва NuGet lockfiles |
| `dotnet test tests/ExpenseTracker.Tests --filter FullyQualifiedName~Chess -c Release --no-restore` | passed | Два тести. Ізольована PostgreSQL 14.18 із міграцією, 105 напівходів Chess.com, власність, ідемпотентність, імітований Sub2API |
| `npm run typecheck`, `npm run lint`, `npm run build` | passed | Два наявні попередження ESLint. Next.js 16.4.3 повідомляє про відому вразливість у збірці |
| Playwright у Chrome | passed | Імпорт, очікування, дошка, до/після, огляд, uk/en, 320–1440 px, manifest. API імітовано. Скриншоти в `output/chess/` |
| Chrome DevTools `Page.getInstallabilityErrors` | passed | Тимчасовий звичайний профіль і локальний manifest |
| Ruff format/lint, pytest | passed | 24 тести бота, імітований Telegram |
| `docker compose --project-directory . --env-file .env.example -f deploy/compose.yaml config --quiet` | passed | Синтаксис та інтерполяція Compose |

Живі Sub2API, Telegram WebView, встановлення з iPhone та Coolify не
перевірялися. Збірку контейнерів і повний backend suite не запускали.

## Сумісність і випуск

Перед запуском нового backend Compose застосовує міграцію `AddChessGames`.
Для AI задайте `SUB2API_BASE_URL` і `SUB2API_API_KEY` у Coolify. Видалення
таблиці під час відкату призведе до втрати шахової історії. Коміт, push
і деплой не виконувалися.
