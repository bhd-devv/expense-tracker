export const sharingCopy = {
  uk: {
    title: "Спільний доступ",
    description:
      "Ви й партнер зможете переглядати історію, майбутні витрати та категорії одне одного. Редагувати записи може їхній власник.",
    scope: "Чиї витрати показувати",
    both: "Обидва",
    mine: "Мої",
    partner: "Партнера",
    partnerCategories: "Категорії партнера",
    create: "Створити запрошення",
    cancel: "Скасувати запрошення",
    inviteCode: "Код запрошення",
    sendCode:
      "Передайте код партнеру. Він діє 24 години та спрацьовує один раз.",
    pending:
      "Є активне запрошення. Якщо код загубився, скасуйте його й створіть нове.",
    copy: "Копіювати код",
    copied: "Код скопійовано.",
    copyFailed: "Виділіть і скопіюйте код вручну.",
    accept: "Підтвердити спільний доступ",
    receivedCode: "Код від партнера",
    connected: "Спільний доступ увімкнено.",
    disconnect: "Відключити доступ",
    confirmDisconnect: "Відключити спільний доступ для вас обох?",
    invalid: "Код недійсний, уже використаний або його строк дії минув.",
    conflict: "Стан доступу змінився. Оновіть його перед наступною дією.",
    unknown:
      "Результат дії невідомий. Оновіть стан доступу перед наступною дією.",
  },
  en: {
    title: "Sharing",
    description:
      "You and your partner can view each other’s history, future expenses, and categories. Each person can edit their own records.",
    scope: "Whose expenses to show",
    both: "Both",
    mine: "Mine",
    partner: "Partner’s",
    partnerCategories: "Partner’s categories",
    create: "Create invitation",
    cancel: "Cancel invitation",
    inviteCode: "Invitation code",
    sendCode:
      "Send the code to your partner. It expires in 24 hours and can only be used once.",
    pending:
      "You have an active invitation. If you lost the code, cancel it and create a new one.",
    copy: "Copy code",
    copied: "Code copied.",
    copyFailed: "Select and copy the code manually.",
    accept: "Confirm sharing",
    receivedCode: "Code from your partner",
    connected: "Sharing is active.",
    disconnect: "Disconnect sharing",
    confirmDisconnect: "Disconnect sharing for both accounts?",
    invalid: "This code is invalid, has already been used, or has expired.",
    conflict: "The sharing status changed. Refresh it before trying again.",
    unknown: "The result is unknown. Refresh sharing before trying again.",
  },
};

export type ExpenseScope = "both" | "mine" | "partner";
