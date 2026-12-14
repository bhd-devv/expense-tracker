# Зняття й повернення в журналі накопичень

Дата 2026-12-14.

В особистих і спільних накопиченнях є дії «Поповнити», «Зняти» й
«Повернути». Повернення збільшує залишок і має окремий тип у журналі.
Для нового зняття зі спільного рахунку потрібна назва. Авторство
спільних операцій відображається як «Я» або «Партнер». Ці операції
обліковуються лише в журналі накопичень.

| Перевірка | Результат |
| --- | --- |
| `dotnet test tests/ExpenseTracker.Tests -c Release --filter 'FullyQualifiedName~Savings'` | 7 пройшли на ізольованій PostgreSQL 14, з EF міграціями. |
| `dotnet test tests/ExpenseTracker.Tests -c Release --no-build` | 110 пройшли, 1 тест аналізу шахів пропущено. |
| `python3 scripts/generate_contracts.py --url http://127.0.0.1:35438/openapi/v1.json` | OpenAPI і типи TypeScript згенеровано. |
| `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build` | Пройшли. ESLint залишив два наявні попередження. Next.js зупинив перший запуск збірки через попередження безпеки для встановленої версії. Повторна збірка пройшла. |
| Playwright `run-code --filename output/savings-returns/smoke.js` | Пройшла в Chrome з тестовим API. Перевірено назву зняття, авторство, повернення, повтор після втрати відповіді, особисту історію та ширини 320–1280 px. |
| `python3 scripts/check_docs.py --check`, `git diff --check` | Пройшли. |

Telegram WebView і Coolify не перевірялися. Для релізу потрібна міграція
`AddSavingsReturns` і одночасна доступність оновленого клієнта та API.
