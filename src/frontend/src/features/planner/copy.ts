import { ApiError } from "@/lib/api";
import { dictionaries, type Language } from "@/lib/i18n";

export const plannerCopy = {
  uk: {
    title: "Планер",
    today: "Сьогодні",
    all: "Усі справи",
    settings: "Параметри",
    add: "Додати справу",
    voice: "Додати голосом",
    describeTask: "Опишіть справу",
    parseTask: "Розібрати",
    textDraftInfo: "OpenRouter підготує чернетку з вашого опису.",
    reviewDraft: "Перевірити чернетку",
    unclearTask: "Опишіть одну конкретну справу й спробуйте ще раз.",
    openContent: "До списку справ",
    updated: "Зміни збережено",
    agenda: "План дня",
    todayEmpty: "На сьогодні справ немає",
    todayEmptyHint: "Додайте справу або призначте дедлайн зі списку.",
    allEmpty: "Поки що справ немає",
    allEmptyHint: "Додайте першу справу й заплануйте дедлайн.",
    noResults: "Справи не знайдено",
    noResultsHint: "Змініть запит або виберіть інший фільтр.",
    search: "Пошук справ",
    filter: "Фільтр справ",
    everything: "Усі",
    active: "Активні",
    priority: "Пріоритет",
    priorities: { low: "Низький", normal: "Звичайний", high: "Високий" },
    groups: {
      overdue: "Прострочені",
      today: "На сьогодні",
      upcoming: "Заплановані",
      unscheduled: "Без дедлайну",
      done: "Виконані",
    },
    doneAction: "Позначити виконаною",
    reopenAction: "Повернути в активні",
    edit: "Редагувати справу",
    name: "Назва",
    notes: "Нотатка",
    deadline: "Дедлайн",
    noDeadline: "Без дедлайну",
    date: "Дата",
    noDate: "Без дати",
    time: "Час",
    tomorrow: "Перенести на завтра",
    missed: "Нагадати в Telegram, якщо прострочено",
    notice: {
      sending: "Надсилаємо в Telegram",
      sent: "Надіслано в Telegram",
      failed: "Telegram відхилив сповіщення",
      unknown: "Доставку не підтверджено",
    },
    deleteAction: "Видалити справу",
    deleteQuestion: "Видалити цю справу?",
    remove: "Видалити",
    voiceHeading: "Голосова чернетка",
    voiceInfo:
      "OpenRouter розпізнає голос і підготує чернетку, яку ви зможете перевірити.",
    record: "Записати голос",
    stop: "Завершити запис",
    processing: "Готуємо чернетку…",
    gettingMic: "Запитуємо доступ до мікрофона…",
    rec: "Запис триває",
    audioError:
      "Мікрофон недоступний. Перевірте дозволи або введіть справу вручну.",
    useText: "Або опишіть справу текстом",
    example: "Завтра о 18:00 забрати посилку",
    makeDraft: "Підготувати чернетку",
    transcript: "Початковий текст",
    clarify: "Уточніть дату й час або збережіть справу без дедлайну.",
    aiConsent: "Увімкніть AI у параметрах, щоб диктувати справи.",
    aiFailed:
      "Чернетку не вдалося підготувати. Спробуйте ще раз або введіть справу вручну.",
    invalidDeadline: "Виберіть коректні дату й час для вашого часового поясу.",
    missingTask: "Ця справа більше недоступна.",
    unknown:
      "Результат зміни невідомий. Повторіть той самий запит або перечитайте список.",
    reread: "Перечитати список",
    previous: "Попередня",
    next: "Наступна",
  },
  en: {
    title: "Planner",
    today: "Today",
    all: "All tasks",
    settings: "Settings",
    add: "Add task",
    voice: "Add by voice",
    describeTask: "Describe the task",
    parseTask: "Parse task",
    textDraftInfo: "OpenRouter prepares a draft from your description.",
    reviewDraft: "Review draft",
    unclearTask: "Describe one specific task and try again.",
    openContent: "Skip to tasks",
    updated: "Changes saved",
    agenda: "Day plan",
    todayEmpty: "No tasks for today",
    todayEmptyHint: "Add a task or set a deadline from the list.",
    allEmpty: "No tasks yet",
    allEmptyHint: "Add your first task and set a deadline.",
    noResults: "No matching tasks",
    noResultsHint: "Change your search or choose a different filter.",
    search: "Search tasks",
    filter: "Filter tasks",
    everything: "All",
    active: "Active",
    priority: "Priority",
    priorities: { low: "Low", normal: "Normal", high: "High" },
    groups: {
      overdue: "Overdue",
      today: "Due today",
      upcoming: "Upcoming",
      unscheduled: "No deadline",
      done: "Completed",
    },
    doneAction: "Mark complete",
    reopenAction: "Reopen",
    edit: "Edit task",
    name: "Title",
    notes: "Notes",
    deadline: "Deadline",
    noDeadline: "No deadline",
    date: "Date",
    noDate: "No date",
    time: "Time",
    tomorrow: "Move to tomorrow",
    missed: "Notify me on Telegram when overdue",
    notice: {
      sending: "Sending on Telegram",
      sent: "Sent on Telegram",
      failed: "Telegram rejected the notification",
      unknown: "Delivery wasn’t confirmed",
    },
    deleteAction: "Delete task",
    deleteQuestion: "Delete this task?",
    remove: "Delete",
    voiceHeading: "Voice draft",
    voiceInfo:
      "OpenRouter transcribes your recording and prepares a draft for you to review.",
    record: "Record voice",
    stop: "Stop recording",
    processing: "Preparing draft…",
    gettingMic: "Requesting microphone access…",
    rec: "Recording",
    audioError:
      "Microphone unavailable. Check your permissions or enter the task manually.",
    useText: "Or describe the task in writing",
    example: "Tomorrow at 6 pm, pick up a parcel",
    makeDraft: "Prepare draft",
    transcript: "Original text",
    clarify: "Confirm the date and time or save the task without a deadline.",
    aiConsent: "Turn on AI in Settings to dictate tasks.",
    aiFailed:
      "The draft couldn’t be prepared. Try again or enter the task manually.",
    invalidDeadline: "Choose a valid date and time in your time zone.",
    missingTask: "This task is no longer available.",
    unknown:
      "The outcome is unclear. Retry the same request or reload the list.",
    reread: "Reload list",
    previous: "Previous",
    next: "Next",
  },
};

export function plannerError(error: unknown, lang: Language, ai = false) {
  const t = plannerCopy[lang];
  const common = dictionaries[lang];
  if (error instanceof ApiError) {
    if (error.status === 429) return common.rateLimit;
    if (error.status === 409) return common.conflict;
    if (
      error.code === "invalid_deadline" ||
      error.code === "ambiguous_deadline"
    )
      return t.invalidDeadline;
    if (error.code === "not_found") return t.missingTask;
    if (error.code === "ai_consent_required") return t.aiConsent;
    if (error.code === "planner_unclear") return t.unclearTask;
    if (error.code === "unknown" || (!ai && error.status >= 500))
      return t.unknown;
  }
  return ai ? t.aiFailed : common.connection;
}
