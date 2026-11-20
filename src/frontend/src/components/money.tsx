import { currencySymbol, money, type Language } from "@/lib/i18n";

export default function Money({
  amount,
  currency,
  lang,
}: {
  amount: string;
  currency: string;
  lang: Language;
}) {
  const formatted = money(amount, currency, lang);
  const symbol = currencySymbol(currency);
  return (
    <span className="money">
      <span>{formatted.slice(0, -(symbol.length + 1))}</span>{" "}
      <span className="money-currency" title={currency}>
        {symbol}
      </span>
    </span>
  );
}
