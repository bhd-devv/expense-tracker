# Особисті накопичення поза партнерством

Дата 2026-12-04.

## Результат

Без партнера власник створює рахунки, переглядає свій журнал, поповнює,
списує та видаляє. Підключення переносить наявні рахунки обох учасників
із залишками й історією до спільного журналу. Роз'єднання закриває
доступ до спільного журналу та повертає можливість створювати особисті
рахунки. [Контракт продукту](../product.md)

## Перевірки

- `dotnet test tests/ExpenseTracker.Tests -c Release --no-restore --filter 'FullyQualifiedName~Savings|FullyQualifiedName~ProfileCurrencyRelabels'` пройшов. Шість тестів на ізольованій PostgreSQL 14.
- `npm run typecheck`, `npm run lint`, `npm run format:check` і `npm run build` пройшли. ESLint залишив два попередження у файлах `public/assets/moments`.
- У Chromium на локальній збірці з PostgreSQL власник створив і поповнив особистий рахунок. Другий профіль побачив рахунок після підключення, поповнив його й дочекався оновлення балансу у першого профілю. Докази в `output/personal-savings/`.
- `python3 scripts/check_docs.py --check` і `git diff --check` пройшли.

## Оновлення

API та Mini App використовують наявну схему `SharedSavingsAccounts`.
Перевірка охопила локальний Chromium і тестову базу.
