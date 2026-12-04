export const sharingCopy = {
  uk: {
    title: "Спільний доступ",
    scope: "Чиї витрати показувати",
    incomeScope: "Чиї доходи показувати",
    both: "Обидва",
    categoryScope: "Належність категорій",
    shared: "Спільні",
    mine: "Мої",
    partner: "Партнера",
    create: "Створити запрошення",
    cancel: "Скасувати запрошення",
    inviteCode: "Код запрошення",
    sendCode:
      "Передайте код партнеру. Він діє 24 години та спрацьовує один раз.",
    pending: "Є активне запрошення. Потрібен новий код? Скасуйте поточне.",
    copy: "Копіювати код",
    copied: "Код скопійовано.",
    copyFailed: "Виділіть і скопіюйте код вручну.",
    accept: "Підключитися за кодом",
    receivedCode: "Код від партнера",
    accessDetails:
      "Ви обоє зможете переглядати категорії, витрати й доходи одне одного та керувати спільними накопиченнями. Наявні особисті накопичення обох учасників стануть спільними.",
    connected: "Спільний доступ увімкнено.",
    disconnect: "Відключити доступ",
    confirmDisconnect:
      "Відключити спільний доступ для вас обох? Спільні накопичення зникнуть з ваших списків.",
    invalid: "Код недійсний, уже використаний або його строк дії минув.",
    conflict: "Стан доступу змінився. Оновіть його перед наступною дією.",
    unknown:
      "Результат дії невідомий. Оновіть стан доступу перед наступною дією.",
  },
  en: {
    title: "Sharing",
    scope: "Whose expenses to show",
    incomeScope: "Whose income to show",
    both: "Both",
    categoryScope: "Category ownership",
    shared: "Shared",
    mine: "Mine",
    partner: "Partner’s",
    create: "Create invitation",
    cancel: "Cancel invitation",
    inviteCode: "Invitation code",
    sendCode:
      "Send the code to your partner. It expires in 24 hours and can only be used once.",
    pending:
      "An invitation is active. To get a new code, cancel the current invitation.",
    copy: "Copy code",
    copied: "Code copied.",
    copyFailed: "Select and copy the code manually.",
    accept: "Connect with code",
    receivedCode: "Code from your partner",
    accessDetails:
      "You’ll both be able to view each other’s categories, expenses, and income and manage shared savings. Any existing personal savings from either partner will become shared.",
    connected: "Sharing is active.",
    disconnect: "Disconnect sharing",
    confirmDisconnect:
      "Disconnect sharing for both accounts? Shared savings will disappear from both lists.",
    invalid: "This code is invalid, has already been used, or has expired.",
    conflict: "The sharing status changed. Refresh it before trying again.",
    unknown: "The result is unknown. Refresh sharing before trying again.",
  },
};

export type ExpenseScope = "both" | "mine" | "partner";

export const incomeScopes = ["mine", "partner"] as const;
export type IncomeScope = (typeof incomeScopes)[number];

export const categoryScopes = ["mine", "partner", "shared"] as const;
export type CategoryScope = (typeof categoryScopes)[number];
