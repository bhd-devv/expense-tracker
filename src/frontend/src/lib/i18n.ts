export type Language = "uk" | "en";

const en = {
  brand: "Expense tracker",
  overview: "Overview",
  expenses: "Expenses",
  reports: "Reports",
  incomeReports: "Income reports",
  incomeReportError: "Could not load the income breakdown.",
  incomeReportHint:
    "No income for the selected period. Change the dates or add income.",
  incomes: "Income",
  viewExpenses: "View expenses",
  viewIncomes: "View income",
  emptyCategoryExpenses: "No expenses in this category",
  emptyCategoryIncomes: "No income in this category",
  addIncome: "Add income",
  editIncome: "Edit income",
  emptyIncomes: "No income yet",
  sharedCategory: "Shared",
  incomeHint: "Record an amount, category, description and date.",
  incomeCategoryHint: "Create an income category to add your first record.",
  incomeTotal: "Income for selected period",
  incomeSaved: "Income saved",
  incomeDeleted: "Income deleted",
  incomeUnknown:
    "The result is unknown. Retry the saved operation to establish its result before making another change.",
  categories: "Categories",
  savings: "Savings accounts",
  newSavings: "Create account",
  deleteSavings: "Delete account",
  savingsDeleted: "Account deleted",
  confirmDeleteSavings:
    "Delete this account and its transaction history? This action cannot be undone.",
  confirmDeleteSharedSavings:
    "Delete this account and its transaction history for both partners? This action cannot be undone.",
  emptySavings: "No savings accounts yet",
  savingsBalance: "Balance",
  editSavings: "Edit savings account",
  savingsBalanceLimit: "Balance limit",
  savingsNoLimit: "No limit",
  savingsLimitHint:
    "Leave blank for no limit. The limit shows when the balance is over the set amount.",
  savingsDefaultIcon: "Reset icon",
  savingsDebt: "Outstanding debt",
  deposit: "Add money",
  withdrawal: "Withdraw",
  savingsReturn: "Return money",
  savingsBorrow: "Borrow",
  depositRecord: "Deposit",
  withdrawalRecord: "Withdrawal",
  savingsReturnRecord: "Return",
  savingsBorrowRecord: "Loan",
  savingsRepaymentRecord: "Loan repayment",
  savingsEntryKind: "Transaction type",
  savingsCashActions: "Account movements",
  savingsDebtActions: "Loan movements",
  savingsWithdrawalTitle: "What did you withdraw money for?",
  savingsWithdrawalTitleRequired: "Enter a name for the withdrawal.",
  savingsBorrowTitle: "What did you borrow the money for?",
  savingsBorrowTitleRequired: "Enter a name for the loan.",
  savingsRepaymentExceedsDebt: "The repayment exceeds the outstanding debt.",
  savingsBorrowRepaid:
    "Deleting this loan would leave repayments above the amount borrowed.",
  savingsAuthorMe: "Me",
  savingsAuthorPartner: "Partner",
  savingsHistory: "Transaction history",
  emptySavingsHistory: "No transactions yet",
  savingsNote: "Note (optional)",
  savingsBack: "All accounts",
  savingsHome: "Back to overview",
  savingsSaved: "Transaction saved",
  savingsEntryDetails: "Transaction details",
  deleteSavingsEntry: "Delete transaction",
  savingsEntryDeleted: "Transaction deleted",
  savingsEntryUsed:
    "Deleting this transaction would make the account balance negative.",
  insufficientSavings:
    "Not enough money in this account. Refresh the balance or enter a smaller amount.",
  savingsUnknown:
    "The result is unknown. Retry this same operation to establish the result before adding another.",
  savingsLimit: "The savings account limit has been reached.",
  savingsPending:
    "An operation is awaiting confirmation. Retry it to establish the result.",

  emptyCategories: "No categories yet",
  monthlyLimit: "Monthly limit",
  totalMonthlyLimit: "Total monthly limit",
  setLimit: "Set limit",
  editLimit: "Edit limit",
  removeLimit: "Remove limit",
  limitUsed: "Used",
  limitExceeded: "Limit exceeded",
  limitCurrencyHint: "All category expenses count toward the limit.",
  icon: "Icon",
  chooseIcon: "Choose icon",
  searchIcons: "Search icons…",
  iconGroup: "Icon group",
  allIcons: "All icons",
  noIcons: "No icons found. Try another search.",
  settings: "Settings",
  settingsNav: "Settings",
  add: "Add",
  monthSpending: "Spending this month",
  reportEmptyBody: "Choose a different date range or category",
  recent: "Recent expenses",
  seeAll: "All",
  empty: "No expenses yet",
  emptyBody: "Add one by text or voice.",
  quickAdd: "Add expense",
  inputMode: "Expense entry",
  clarifyDate:
    "Choose the expense date: the date in the description was unclear.",
  placeholder: "Coffee 85 UAH…",
  parse: "Continue",
  processing: "Processing…",
  voice: "Record a voice note",
  voiceShort: "Voice",
  stop: "Stop recording",
  recording: "Recording · up to 2 minutes",
  micError: "Microphone unavailable. You can still type your expense.",
  saved: "Expense saved",
  updated: "Saved",
  deleted: "Expense deleted",
  cancel: "Cancel",
  save: "Save",
  update: "Save",
  edit: "Edit",
  remove: "Delete",
  removeCategoryWithRecords: "Delete category and its records",
  categoryDeleted: "Category and its records deleted",
  archiveCategory: "Archive shared category",
  restoreCategory: "Restore shared category",
  categoryArchived: "Shared category archived; expenses are preserved",
  categoryRestored: "Shared category restored",
  draft: "New expense",
  amount: "Amount",
  description: "Description",
  category: "Category",
  date: "Date",
  choose: "Choose…",
  transcript: "Recognised text",
  filters: "Filters",
  from: "From",
  to: "To",
  all: "All",
  previous: "Previous",
  next: "Next",
  page: "Page",
  noReport: "Nothing to report yet",
  name: "Name",
  currency: "Currency",
  currencyHint:
    "Applies everywhere. Changing the currency keeps all amounts unchanged.",
  archived: "Archived",
  create: "Create",
  createCategory: "Create category",
  editCategory: "Edit category",
  language: "Language",
  theme: "Theme",
  light: "Light",
  lavender: "Lavender",
  aurora: "Aurora",
  dark: "Dark",
  auto: "Match device",
  timezone: "Time zone",
  consent: "AI processing",
  aiProcessingNotice:
    "OpenRouter processes text and audio. For expenses, it also receives categories.",
  consentNeeded: "Enable AI processing in Settings to use text or voice.",
  logout: "Sign out",
  signedOut:
    "You have signed out. Reopen the app in Telegram to sign in again.",
  openTelegram: "Open in Telegram",
  signInTitle: "Your expenses",
  signInBody: "Open in Telegram to sign in securely.",
  telegramLaunch:
    "Return to the bot and open the app with the button below its message or the Lime menu button next to the message field.",
  retry: "Try again",
  loading: "Loading…",
  connection: "Unable to connect. Check your connection and try again.",
  rateLimit: "Too many requests. Wait a minute and try again.",
  conflict:
    "This record has changed. Refresh and check it before saving again.",
  invalid: "Check the entered values and try again.",
  aiError: "AI is unavailable. You can fill in this draft manually.",
  clarify: "Please check the amount and category.",
  expired: "This draft expired. Start a new expense.",
  unknown:
    "The result is not yet known. Refresh to check before creating another expense.",
  food: "Food & drinks",
  transport: "Transport",
  shopping: "Shopping",
  home: "Home",
  health: "Health",
  leisure: "Leisure",
  other: "Other",
  close: "Close",
  total: "Total",
  dayTotal: "Day total",
  emptyExpenseDay: "No expenses for this day.",
  moreExpenses: "Show more expenses",
  refresh: "Refresh",
  draftStored: "Your draft is still here",
  recover: "Open draft",
  spentIn: "Spent in {month}",
  today: "Today",
  yesterday: "Yesterday",
  savingsShort: "Savings",
  appearance: "Appearance",
  moneyAndTime: "Currency and time",
};

const uk: typeof en = {
  brand: "Трекер витрат",
  overview: "Огляд",
  expenses: "Витрати",
  reports: "Звіти",
  incomeReports: "Звіти доходів",
  incomeReportError: "Не вдалося завантажити розподіл доходів.",
  incomeReportHint:
    "За вибраний період немає доходів. Змініть дати або додайте дохід.",
  incomes: "Доходи",
  viewExpenses: "Переглянути витрати",
  viewIncomes: "Переглянути доходи",
  emptyCategoryExpenses: "У цій категорії немає витрат",
  emptyCategoryIncomes: "У цій категорії немає доходів",
  addIncome: "Додати дохід",
  editIncome: "Редагувати дохід",
  emptyIncomes: "Доходів ще немає",
  sharedCategory: "Спільна",
  incomeHint: "Вкажіть суму, категорію, опис і дату доходу.",
  incomeCategoryHint: "Створіть категорію доходів, щоб додати перший запис.",
  incomeTotal: "Доходи за вибраний період",
  incomeSaved: "Дохід збережено",
  incomeDeleted: "Дохід видалено",
  incomeUnknown:
    "Результат невідомий. Повторіть збережену операцію, щоб встановити результат перед наступними змінами.",
  categories: "Категорії",
  savings: "Накопичувальні рахунки",
  newSavings: "Створити рахунок",
  deleteSavings: "Видалити рахунок",
  savingsDeleted: "Рахунок видалено",
  confirmDeleteSavings:
    "Видалити рахунок та історію його операцій? Цю дію не можна скасувати.",
  confirmDeleteSharedSavings:
    "Видалити рахунок та історію його операцій для обох партнерів? Цю дію не можна скасувати.",
  emptySavings: "Поки немає накопичувальних рахунків",
  savingsBalance: "Залишок",
  editSavings: "Редагувати рахунок",
  savingsBalanceLimit: "Ліміт залишку",
  savingsNoLimit: "Без ліміту",
  savingsLimitHint:
    "Залиште поле порожнім, щоб прибрати ліміт. Якщо залишок перевищить цю суму, з’явиться попередження.",
  savingsDefaultIcon: "Скинути іконку",
  savingsDebt: "Борг",
  deposit: "Поповнити",
  withdrawal: "Зняти",
  savingsReturn: "Повернути",
  savingsBorrow: "Позичити",
  depositRecord: "Поповнення",
  withdrawalRecord: "Зняття",
  savingsReturnRecord: "Повернення",
  savingsBorrowRecord: "Позика",
  savingsRepaymentRecord: "Погашення боргу",
  savingsEntryKind: "Тип операції",
  savingsCashActions: "Поповнення і зняття",
  savingsDebtActions: "Позика і погашення",
  savingsWithdrawalTitle: "На що зняли кошти?",
  savingsWithdrawalTitleRequired: "Вкажіть, на що зняли кошти.",
  savingsBorrowTitle: "На що позичили кошти?",
  savingsBorrowTitleRequired: "Вкажіть, на що позичили кошти.",
  savingsRepaymentExceedsDebt: "Сума повернення перевищує залишок боргу.",
  savingsBorrowRepaid:
    "Після видалення позики сума погашень перевищила б суму позик.",
  savingsAuthorMe: "Я",
  savingsAuthorPartner: "Партнер",
  savingsHistory: "Історія операцій",
  emptySavingsHistory: "Поки немає операцій",
  savingsNote: "Нотатка (необов’язково)",
  savingsBack: "Усі рахунки",
  savingsHome: "На головну",
  savingsSaved: "Операцію збережено",
  savingsEntryDetails: "Деталі операції",
  deleteSavingsEntry: "Видалити операцію",
  savingsEntryDeleted: "Операцію видалено",
  savingsEntryUsed:
    "Після видалення цієї операції залишок на рахунку став би від’ємним.",
  insufficientSavings:
    "На рахунку недостатньо коштів. Оновіть залишок або вкажіть меншу суму.",
  savingsUnknown:
    "Результат невідомий. Повторіть цю саму операцію, щоб встановити результат перед додаванням іншої.",
  savingsLimit: "Досягнуто ліміту накопичувальних рахунків.",
  savingsPending:
    "Є операція з невідомим результатом. Повторіть її, щоб встановити результат.",

  emptyCategories: "Категорій ще немає",
  monthlyLimit: "Місячний ліміт",
  totalMonthlyLimit: "Загальний місячний ліміт",
  setLimit: "Встановити ліміт",
  editLimit: "Змінити ліміт",
  removeLimit: "Прибрати ліміт",
  limitUsed: "Використано",
  limitExceeded: "Ліміт перевищено",
  limitCurrencyHint: "До ліміту входять усі витрати категорії.",
  icon: "Іконка",
  chooseIcon: "Вибрати іконку",
  searchIcons: "Пошук іконок…",
  iconGroup: "Група іконок",
  allIcons: "Усі іконки",
  noIcons: "Іконок не знайдено. Спробуйте інший запит.",
  settings: "Налаштування",
  settingsNav: "Параметри",
  add: "Додати",
  monthSpending: "Витрати за місяць",
  reportEmptyBody: "Виберіть інший період або категорію",
  recent: "Останні витрати",
  seeAll: "Усі",
  empty: "Витрат ще немає",
  emptyBody: "Додайте текстом або голосом.",
  quickAdd: "Додати витрату",
  inputMode: "Введення витрат",
  clarifyDate: "Виберіть дату витрати: дата в описі неоднозначна.",
  placeholder: "Кава 85 грн…",
  parse: "Далі",
  processing: "Обробляємо…",
  voice: "Записати голосове повідомлення",
  voiceShort: "Голос",
  stop: "Завершити запис",
  recording: "Записуємо · до 2 хвилин",
  micError: "Мікрофон недоступний. Можна ввести витрату текстом.",
  saved: "Витрату збережено",
  updated: "Збережено",
  deleted: "Витрату видалено",
  cancel: "Скасувати",
  save: "Зберегти",
  update: "Зберегти",
  edit: "Редагувати",
  remove: "Видалити",
  removeCategoryWithRecords: "Видалити категорію та її записи",
  categoryDeleted: "Категорію та її записи видалено",
  archiveCategory: "Перемістити спільну категорію в архів",
  restoreCategory: "Відновити спільну категорію",
  categoryArchived: "Спільну категорію архівовано; витрати збережено",
  categoryRestored: "Спільну категорію відновлено",
  draft: "Нова витрата",
  amount: "Сума",
  description: "Опис",
  category: "Категорія",
  date: "Дата",
  choose: "Оберіть…",
  transcript: "Розпізнаний текст",
  filters: "Фільтри",
  from: "Від",
  to: "До",
  all: "Усі",
  previous: "Назад",
  next: "Далі",
  page: "Сторінка",
  noReport: "Поки немає даних для звіту",
  name: "Назва",
  currency: "Валюта",
  currencyHint:
    "Спільна для всіх сум. Зміна валюти змінює лише позначення, без перерахунку.",
  archived: "В архіві",
  create: "Створити",
  createCategory: "Створити категорію",
  editCategory: "Редагувати категорію",
  language: "Мова",
  theme: "Оформлення",
  light: "Світле",
  lavender: "Лавандове",
  aurora: "Аврора",
  dark: "Темне",
  auto: "Як на пристрої",
  timezone: "Часовий пояс",
  consent: "AI-обробка",
  aiProcessingNotice:
    "OpenRouter обробляє текст і аудіо. Для витрат він також отримує категорії.",
  consentNeeded:
    "Увімкніть AI-обробку в налаштуваннях для введення текстом або голосом.",
  logout: "Вийти",
  signedOut:
    "Ви вийшли. Відкрийте застосунок знову в Telegram для нового входу.",
  openTelegram: "Відкрити в Telegram",
  signInTitle: "Ваші витрати",
  signInBody: "Відкрийте в Telegram для безпечного входу.",
  telegramLaunch:
    "Поверніться до бота й відкрийте застосунок кнопкою під його повідомленням або кнопкою меню Lime біля поля введення.",
  retry: "Спробувати ще",
  loading: "Завантаження…",
  connection:
    "Не вдалося підключитися. Перевірте з’єднання та спробуйте ще раз.",
  rateLimit: "Забагато запитів. Зачекайте хвилину й спробуйте ще раз.",
  conflict:
    "Запис уже змінився. Оновіть дані та перевірте їх перед збереженням.",
  invalid: "Перевірте введені значення та спробуйте ще раз.",
  aiError: "AI зараз недоступний. Заповніть цю чернетку вручну.",
  clarify: "Перевірте суму та категорію.",
  expired: "Строк дії чернетки минув. Створіть нову витрату.",
  unknown:
    "Результат поки невідомий. Оновіть дані перед створенням ще однієї витрати.",
  food: "Їжа та напої",
  transport: "Транспорт",
  shopping: "Покупки",
  home: "Дім",
  health: "Здоров’я",
  leisure: "Дозвілля",
  other: "Інше",
  close: "Закрити",
  total: "Разом",
  dayTotal: "Витрачено за день",
  emptyExpenseDay: "За цей день витрат немає.",
  moreExpenses: "Показати ще витрати",
  refresh: "Оновити",
  draftStored: "Ваша чернетка збережена",
  recover: "Відкрити чернетку",
  spentIn: "Витрати за {month}",
  today: "Сьогодні",
  yesterday: "Вчора",
  savingsShort: "Накопичення",
  appearance: "Вигляд",
  moneyAndTime: "Валюта й час",
};

export const dictionaries = { uk, en };
export type Copy = typeof en;
export function language(value: string): Language {
  return value === "en" ? "en" : "uk";
}
export function categoryName(
  item: { name: string; code?: string | null },
  t: Copy,
) {
  const code = item.code;
  if (
    code === "food" ||
    code === "transport" ||
    code === "shopping" ||
    code === "home" ||
    code === "health" ||
    code === "leisure" ||
    code === "other"
  )
    return t[code];
  return item.name;
}

export function currencySymbol(currency: string) {
  const symbols: Record<string, string> = {
    UAH: "₴",
    USD: "$",
    EUR: "€",
    GBP: "£",
    PLN: "zł",
    JPY: "¥",
  };
  return symbols[currency] ?? currency;
}

export function money(value: string, currency: string, lang: Language) {
  const [whole, fraction = ""] = value.split(".");
  const grouped = new Intl.NumberFormat(
    lang === "uk" ? "uk-UA" : "en-GB",
  ).format(BigInt(whole));
  const decimals = fraction
    ? fraction.padEnd(2, "0")
    : currency === "JPY"
      ? ""
      : "00";
  return `${grouped}${decimals ? `${lang === "uk" ? "," : "."}${decimals}` : ""} ${currencySymbol(currency)}`;
}

export function records(count: number, lang: Language) {
  const plural = new Intl.PluralRules(lang).select(count);
  const word =
    lang === "en"
      ? plural === "one"
        ? "record"
        : "records"
      : plural === "one"
        ? "запис"
        : plural === "few"
          ? "записи"
          : "записів";
  return `${count} ${word}`;
}
