# Редагування накопичувальних рахунків

Дата 2026-12-04.

## Результат

У картці особистого чи спільного рахунка можна змінити назву, вибрати
піктограму з наявного каталогу та встановити або прибрати ліміт залишку.
Перевищення позначається в підсумку рахунка. Міграція додає необов’язкові
поля, а початкова назва зберігається під час перейменування для повторів
запиту створення. Редагування використовує поточну версію рахунка.

## Перевірки

| Команда або сценарій | Результат | Межі |
| --- | --- | --- |
| `dotnet test tests/ExpenseTracker.Tests -c Release --filter FullyQualifiedName~Savings` | 6 пройшли | Ізольована PostgreSQL 14. Звіт у `output/savings-account-editor/postgres-tests.log`. |
| Оновлення з `SharedSavingsAccounts` | Пройшло | Наявний рахунок і його журнал збережено. Доказ у `output/savings-account-editor/upgrade.log`. |
| TypeScript, ESLint, Prettier, Next.js build і перевірка відступів C# | Пройшли | ESLint показав два наявні попередження в `public/assets/moments/`. |
| Playwright CLI у Chromium | Пройшло | 320 px, українська, темна тема, підмінений API. Перевірено назву, піктограму, ліміт, попередження та явний повтор після втрати відповіді. Доказ у `output/savings-account-editor/smoke.log`. |

Telegram WebView і Coolify не перевірялися.

## Випуск

Застосувати `EditSavingsAccounts` штатним кроком міграцій і оновити API та
frontend. [ADR-036](../knowledge/decisions.md#adr-036-редагування-накопичувальних-рахунків)
