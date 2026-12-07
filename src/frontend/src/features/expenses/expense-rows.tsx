import type { DayRow } from "@/components/day-list";
import { CategoryIcon } from "@/features/categories/category-icon";
import { formatEntryDescription } from "@/features/finance/entry-description";
import type { Expense, Item } from "@/lib/api";
import { categoryName, type Copy } from "@/lib/i18n";

export function expenseRows({
  items,
  categories,
  slots,
  connected,
  owners,
  t,
  onEdit,
}: {
  items: Expense[];
  categories: Item[];
  slots: Map<string, string>;
  connected: boolean;
  owners: { mine: string; partner: string };
  t: Copy;
  onEdit: (expense: Expense) => void;
}): DayRow[] {
  return items.map((expense) => {
    const category = categories.find((c) => c.id === expense.categoryId);
    const description = formatEntryDescription(expense.description);
    return {
      id: expense.id,
      date: expense.date,
      title: description,
      meta: (
        <>
          {category ? categoryName(category, t) : t.category}
          {connected && (
            <span
              className="owner"
              data-partner={expense.isPartner || undefined}
            >
              {expense.isPartner ? owners.partner : owners.mine}
            </span>
          )}
        </>
      ),
      amount: expense.amount,
      currency: expense.currency,
      tile: <CategoryIcon icon={category?.icon} code={category?.code} />,
      slot: slots.get(expense.categoryId),
      openLabel: `${t.edit}: ${description}`,
      onOpen: expense.isPartner ? undefined : () => onEdit(expense),
    };
  });
}
