# Архітектура

## Компоненти

```text
Telegram Mini App (Next.js) ── HTTPS /api/* ──> ASP.NET Core ──> PostgreSQL
                                                  ^
Telegram Bot API ── HTTPS webhook ──> Python / aiogram
                                     приватний API
Telegram Bot API <── aiogram (три кнопки, durable inbox через API)
Telegram Bot API <── ASP.NET Core (нагадування Планера)
```

Backend: підтримувана LTS .NET / ASP.NET Core, nullable reference types,
EF Core із PostgreSQL provider, офіційні механізми DI, Options validation,
logging, ProblemDetails, Authentication/Authorization і Antiforgery.
Під час створення scaffold зафіксуй актуальні сумісні SDK і версії пакетів.

Frontend: Next.js App Router, React, strict TypeScript. Server Components
за замовчуванням; Telegram SDK та інтерактивність — у вузьких client boundaries.
Mini App передає автентифікаційні дані backend і працює з API через той самий
origin. Не перенось бізнес-операції або доступ до БД у Next.js Server Actions.

Telegram-бот — окремий Python-сервіс на aiogram 3.x із трьома inline
`web_app` кнопками. Router лише показує меню на приватне повідомлення.
Один async HTTP client звертається до приватного .NET API для durable inbox;
бот не читає профіль, не встановлює actor і не викликає бізнес-сценарії.
Обробка тексту/голосу, фінансів і завдань доступна лише у Web Apps.

Усі бізнес-правила, транскрипція/категоризація через OpenRouter, фінансові
транзакції та доступ до PostgreSQL належать .NET backend. Python не має
прямого доступу до таблиць, не повторює ownership/грошові правила й не
стає другим backend. Межа довіри описана в [security.md](security.md).

Текстові й голосові описи проходять спільний сценарій створення AI-чернетки
на backend із викликами OpenRouter для транскрипції та категоризації.
Детальний контракт — у [product.md](product.md). Виклики AI мають таймаути,
ліміти аудіо/запитів і виконуються поза транзакціями БД. Результат належить
конкретній версії чернетки: запізніла відповідь не відновлює скасовану
чернетку й не перезаписує виправлення користувача. Перед збереженням витрати
backend повторно перевіряє всі інваріанти.

## Цільова структура

```text
AGENTS.md
.agents/
src/
  backend/
    ExpenseTracker.Api/
      Features/
        Auth/
        Users/
        Expenses/
        Categories/
        Reports/
        BotIntegration/
      Infrastructure/
        Persistence/
      Program.cs
    ExpenseTracker.slnx
  frontend/
    src/
      app/
      features/
      components/
      lib/
  bot/
    pyproject.toml
    uv.lock
    src/
      expense_tracker_bot/
        handlers.py
        copy.py
        api.py
        main.py
    tests/
tests/
  ExpenseTracker.Tests/
  ExpenseTracker.IntegrationTests/
deploy/
  compose.yaml
.env.example
```

Це орієнтир для майбутньої реалізації. Не створюй порожні папки, assemblies,
інтерфейси або загальні CRUD-абстракції лише заради структури. Організовуй
сценарій поруч із його DTO, валідацією й endpoint; розділяй за відповідальністю,
коли це допомагає читати код. Не додавай generic repository поверх DbContext,
MediatR, Redis або message broker без підтвердженої потреби.

## Межі й контракти

- Browser endpoints тонкі: вхідні дані, auth context, виклик backend use case.
  Перевірки суми, власника, валюти й категорії живуть на backend і в БД.
- Aiogram handler лише будує три кнопки; бізнес-контракти до бота не входять.
- Власника визначає перевірений серверний контекст; `userId` із клієнтського
  JSON або URL не є джерелом повноважень.
- Публічний контракт API — OpenAPI з backend. Генеруй TypeScript DTO/client
  із нього, перевіряй актуальність генерації. Валідуй зовнішній JSON на межі;
  згенеровані типи самі по собі не перевіряють runtime-дані.
- Приватні bot endpoints теж мають OpenAPI-контракт. Не підтримуй дві
  ручні копії DTO в C# і Python: генеруй потрібні Python-моделі з backend
  схеми та валідуй відповіді. Не додавай ще один універсальний RPC/SDK шар.
- API повертає стабільні коди помилок через ProblemDetails. Канали локалізують
  повідомлення для користувача, не аналізуючи текст exception.
- Пагінація, ліміти та підтримувані фільтри явні; не завантажуй усю історію
  заради одного екрану чи Telegram-повідомлення.

## Встановлений вебзастосунок

Next.js віддає окремий маніфест `standalone` і Apple touch icon для кожного
з маршрутів `/`, `/tasks` і `/planner` на одному публічному HTTPS origin.
Кожна іконка запускає свій маршрут. Дані читаються через той самий `/api/*`.
Backend зберігає короткочасний хеш коду у `WebAppLoginCodes` і створює
сесію через спільний ASP.NET Core cookie handler. Telegram identity та `User.Id`
визначають власника даних у кожній сесії. Протокол описано в
[правилах безпеки](security.md).

## Партнерство й спільні фінансові категорії

`GET /api/expense-view` підтримує `both`, `mine` та `partner`. Каталог
витрат повертає `scope` зі значенням `mine`, `partner`, `shared` або
`history`. Читання доходів підтримує `mine` і `partner`. Активне членство
й записи читаються у PostgreSQL snapshot. API позначає записи партнера
`isPartner` і застосовує валюту профілю автора. Фільтр і звіт використовують
ID фактичної категорії.

Спільна категорія витрат має `ConnectionId` активного партнерства.
`UserId` витрати позначає автора, а foreign key за `CategoryId` посилається
на категорію. Витрату можна додати до власної активної категорії або
категорії поточного зв'язку. Мутації застосовують блокування автора, а
зміни спільної категорії, її місячного ліміту та роз'єднання блокують обох.
`DELETE` спільної категорії встановлює `Archived`, не торкаючись витрат;
обидва учасники можуть відновити її через `PUT`. Особиста категорія й
пов'язані витрати натомість отримують tombstone `Deleted`. Після роз'єднання
стару категорію можна бачити в контексті власних витрат.

`ExpenseSharingInvites` зберігає один хеш коду на власника.
`ExpenseSharingMembers` зберігає два членства зі спільним `ConnectionId` і
унікальним `UserId`. Підтвердження блокує обох власників у стабільному
порядку та погашає код у транзакції створення членств. Роз'єднання видаляє
обидва членства за одним ID і перевіряє участь поточного користувача.

## Узгодженість і повторна доставка

PostgreSQL — єдине джерело стану вебзастосунків, сесій, auth proofs і
отриманих inbox updates. Міграції EF Core версіонуються разом із кодом;
власник схеми й усіх записів — .NET backend. Бот приймає/claim-ить лише inbox.
Service credential не створює User і не дає `user_id`; actor routes видалені.
Фінансові сценарії більше не створюють Telegram outbox повідомлень.
`Conversation`, `DemoSeed` та історичні outbox записи залишено для сумісності
без endpoints, workers чи destructive migration. Деталі — [ADR-020](knowledge/decisions.md).

Унікальний constraint на Telegram user ID захищає одночасний перший вхід
із двох browser sessions. Backend у тій самій транзакції створює профіль,
дві стартові категорії та два пов'язані записи. Блокування за Telegram ID
гарантує, що паралельний вхід знайде вже створений профіль.
Не тримай транзакції під час AI/Telegram I/O.
Inbox lease захищає доставку меню; невідома відповідь Telegram може дати
дубль повідомлення без повтору бізнес-операції.

Для створення витрати Mini App генерує idempotency key на одну підтверджену
операцію та зберігає його до встановлення результату. Backend зберігає key,
власника, тип операції, hash нормалізованих вхідних даних і результат атомарно
зі зміною. Повтор із тим самим key та іншими даними повертає конфлікт.

Idempotency key не є дозволом на прихований retry. Після невідомої відповіді
спочатку встанови результат або запропонуй явну повторну дію з тим самим key.
Не тримай транзакції відкритими під час виклику Telegram або іншого HTTP API.

## Окремий журнал накопичень

Feature `Savings` на .NET обслуговує `/api/savings`: GET списку, POST
створення, DELETE `/{id}?version=...` та GET/POST `/{id}/entries`.
Усі запити browser-session scoped.
Приватних bot workspace endpoints немає.
`SavingsAccounts.ConnectionId` визначає спільний доступ. `UserId` рахунку
й операції фіксує автора. Без активного партнерства доступ має власник
рахунку з порожнім `ConnectionId`. `SavingsEntries.AccountId` посилається на рахунок.
Рахунок зберігає назву, спільну валюту та підсумки Added/Spent
(`numeric(28,4)`). Незмінні операції використовують `numeric(20,4)`.
Account/entry ID є request ID; поля створення рахунка та операції незмінні,
тому окремий hash не потрібен. Account містить version і Deleted tombstone.
Кожен новий entry змінює version, повтор entry її не змінює. Видалення під
блокуванням власника або обох учасників перевіряє version; точний повтор повертає 204. Deleted accounts
не доступні через list/history/add/create retry; journal залишається для
службової цілісності, ID не перевикористовується. [ADR-022](knowledge/decisions.md)
визначає migration і заборону rollback на backend, що ігнорує Deleted.
Мутації визначають доступ під тими самими advisory locks, що й підключення
та роз'єднання. Підключення переносить особисті рахунки й збільшує їхню
версію атомарно зі створенням партнерства. Підсумки й операція зберігаються однією транзакцією.
Список і сторінка журналу читають членство та дані в PostgreSQL snapshot.
DB checks захищають додатну суму, kind і невід'ємний залишок. Зв'язків із
Expense/Category немає. Деталі — [product](product.md).

Валюта в DTO походить із профілю власника особистого рахунку або зі
спільного рахунку. Backend фіксує спільну валюту за профілем автора під
час створення або підключення та ігнорує legacy поле валюти запиту.
Новий запит створення має відповідати очікуваному `ConnectionId` або
`null` в особистому режимі. [ADR-035](knowledge/decisions.md)

## Вебзастосунок завдань

Feature `Tasks` обслуговує browser endpoints `/api/tasks`,
`/api/tasks/{id}`, `/api/tasks/{id}/completion` і `/api/tasks/statistics`. Він не входить у
`MapWorkspace` і не публікується в `/internal/bot/actor`. Frontend — окремий
App Router route `/tasks` у чинному Next.js image, на тому самому HTTPS
origin. Окремі сервіси, секрети, domain або другий bot token не потрібні.

`RecurringTasks` містить власника, immutable дату початку/інтервал,
назву, version і tombstone `Deleted`. `TaskCompletions` має PK
`(UserId, Date, TaskId)` та composite ownership FK до завдання.
Owner advisory lock серіалізує читання визначень/відміток і короткі мутації;
версія змінюється також при відмітці/її прибиранні. DB constraint дозволяє
тільки інтервали 1/2/3/7. Tombstone резервує request ID після видалення:
стара спроба створення не відновлює завдання.

Дати й доступність відмітки обчислює backend за `TimeProvider` і timezone
профілю. Frontend валідує відповіді Zod та показує серверні flags.
Контракт і клієнтські DTO — у спільній OpenAPI-схемі. Python-моделі
генеруються лише з inbox endpoints; фінансові й task DTO до них не входять. Межі — [ADR-019](knowledge/decisions.md).

`GET /api/tasks/statistics` приймає `days` (7, 30, 90 або 0 для всієї
історії) і необов’язковий `taskId`. Backend читає активні розклади й
відмітки власника в одному snapshot PostgreSQL, повертає підсумки,
інтервали історії та числа за днями тижня. Довга історія агрегується
до 30 інтервалів. Сирі відмітки залишаються на сервері.

## Облік доходів

Feature `Incomes` обслуговує browser-only `/api/incomes` і
`/api/income-categories` (GET/POST та PUT/DELETE за ID). DTO генеруються
через спільну OpenAPI; Zod перевіряє JSON на frontend. Auth/CSRF та
власник використовують чинний browser context. До приватного bot API
ці контракти не входять.

`GET /api/income-reports` приймає `from`, `to`, `categoryId` і `scope` та
повертає спільний із витратами `ReportDto` з `Features/Reports`. Групування,
decimal-суми й кількість усіх невидалених доходів власника обчислює backend;
межі дат включні, обернений діапазон відхиляється. Порожній вибір повертає
порожні `totals` і `categories`, чужа категорія не розкриває даних.
Frontend використовує спільний компонент звіту й окремий каталог доходів;
звіт `/api/reports` залишається лише для витрат.

Окремі `IncomeCategories` і `Incomes` мають owner, version, tombstone
Deleted та незмінний CreateHash. Income містить decimal `numeric(20,4)`,
дату, опис і composite ownership FK до категорії. Request ID стає PK.
Owner advisory lock захищає мутації, а snapshot узгоджує підсумок і список.
Створення повторюється лише з тим самим нормалізованим hash; tombstone
не дає відновити видалене старим запитом. Категорії витрат, AI draft,
звітів витрат і накопичень не змінюються. Деталі —
[ADR-021](knowledge/decisions.md) і [product](product.md).

## Планер

`/planner` звертається до browser API `/api/planner` із чинною cookie,
origin і CSRF. Власник береться з серверної сесії. У PostgreSQL
`PlannerItems` ключем є пара власника та ідентифікатора справи.
`Version` і коротке блокування власника захищають редагування. Повтор
того самого запиту створення повертає запис, а видалення зберігає ID
для захисту від повторного створення. Пошук і пагінацію виконує backend.

У .NET worker атомарно захоплює нагадування після дедлайну та перевіряє
стан справи безпосередньо перед Telegram-запитом. Стан ідентифікується
окремим ID спроби. Зміна дедлайну скидає його, тому результат старого
запиту не перезаписує нове нагадування. HTTP 429 відкладає повтор за
`retry_after`. Таймаут, помилка сервера Telegram або незавершена спроба
отримують статус непідтвердженої доставки, який показується в інтерфейсі.

## Видалення категорій і фінансових записів

`Categories` та `Expenses` отримують прапорець `Deleted`.
`IncomeCategories` та `Incomes` використовують наявний прапорець.
Видалення категорії змінює її версію та версії всіх активних записів
власника в одній транзакції. Блокування власників серіалізує видалення
спільної категорії з додаванням або перенесенням їхніх записів.
Ідентичний повтор запиту підтримується через версію. Вибір категорії в
готовій чернетці очищається, а AI-результат повторно перевіряє категорію
під блокуванням користувача перед збереженням. Каталоги, списки, місячні
ліміти й звіти відфільтровують видалене.
