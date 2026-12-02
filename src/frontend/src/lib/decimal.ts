// Exact money arithmetic: decimal strings are scaled to 4 places as BigInt.
export function scaled(value: string) {
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = value.replace("-", "").split(".");
  const result = BigInt(
    `${whole || "0"}${fraction.padEnd(4, "0").slice(0, 4)}`,
  );
  return negative ? -result : result;
}

export function unscaled(value: bigint) {
  const digits = (value < 0n ? -value : value).toString().padStart(5, "0");
  const fraction = digits.slice(-4).replace(/0+$/, "");
  return `${value < 0n ? "-" : ""}${digits.slice(0, -4)}${fraction ? `.${fraction}` : ""}`;
}

// Share of a total in tenths of a percent, for display only.
export function share(value: string | bigint, total: string | bigint) {
  const part = typeof value === "string" ? scaled(value) : value;
  const sum = typeof total === "string" ? scaled(total) : total;
  return sum > 0n ? Number((part * 1000n) / sum) / 10 : 0;
}
