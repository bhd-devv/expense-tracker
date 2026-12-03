export const sharingCopy = {
  uk: {
    title: "Спільний доступ",
    scope: "Чиї витрати показувати",
    both: "Обидва",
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
    connected: "Спільний доступ увімкнено.",
    syncCategories: "Синхронізувати категорії",
    syncNeeded:
      "Синхронізуйте категорії, щоб бачити витрати партнера у відповідних категоріях.",
    synced: "Категорії синхронізовано.",
    disconnect: "Відключити доступ",
    confirmDisconnect: "Відключити спільний доступ для вас обох?",
    invalid: "Код недійсний, уже використаний або його строк дії минув.",
    conflict: "Стан доступу змінився. Оновіть його перед наступною дією.",
    unknown:
      "Результат дії невідомий. Оновіть стан доступу перед наступною дією.",
  },
  en: {
    title: "Sharing",
    scope: "Whose expenses to show",
    both: "Both",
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
    connected: "Sharing is active.",
    syncCategories: "Sync categories",
    syncNeeded:
      "Sync categories to see your partner’s expenses in the matching categories.",
    synced: "Categories synced.",
    disconnect: "Disconnect sharing",
    confirmDisconnect: "Disconnect sharing for both accounts?",
    invalid: "This code is invalid, has already been used, or has expired.",
    conflict: "The sharing status changed. Refresh it before trying again.",
    unknown: "The result is unknown. Refresh sharing before trying again.",
  },
};

export type ExpenseScope = "both" | "mine" | "partner";
