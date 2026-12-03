# Планер разових справ у Telegram

Дата: 2026-12-03. [Задача](../tasks/planner-2026-12-03/README.md)

## Результат

Третя inline-кнопка відкриває `/planner` із ручним і голосовим
створенням справ, нотатками, пріоритетами, дедлайнами, перенесенням,
пошуком, фільтрами й історією виконання. Теми та мобільна навігація
спільні з трекером витрат. .NET надсилає прострочення через Bot API
з кнопкою відкриття справи. Контракт і типи згенеровано з OpenAPI.

## Перевірки

| Команда або сценарій | Результат | Межі |
| --- | --- | --- |
| Release build .NET і Next.js, frontend typecheck/lint/prettier | Пройшли | ESLint показав 2 давні попередження у vendored assets |
| `dotnet format --verify-no-changes` | Змінені файли пройшли | Повний прогін виявив давні проблеми форматування |
| `dotnet test` | 91 пройшов, 4 отримали 401 | Ті самі 4 помилки на незміненому HEAD |
| `dotnet test --filter FullyQualifiedName~Planner` | 3 пройшли | PostgreSQL 14, `AddPlanner`, підмінний Telegram |
| `uv run --frozen pytest -q`, Ruff і mypy | 24 пройшли | Синтетичний Telegram transport |
| Playwright Chromium | Пройшов | CRUD, посилання на справу, пошук, uk/en, 5 тем, 320–1440 px, синтетичний мікрофон і підмінний OpenRouter |
| Docker Compose config і документація | Пройшли | Локальна конфігурація |

Докази в `output/planner/`. Реальні Telegram, OpenRouter і Coolify
залишаються поза межами локальних прогонів.

## Сумісність і rollout

`AddPlanner` додає таблицю та індекс. Після міграції оновлюються API,
frontend і bot. Поточний webhook обробляє launch menu без повторної
реєстрації. Під час rollback images таблиця зберігається.
[Інструкція Coolify](../../docs/deployment.md#реліз-планера)
