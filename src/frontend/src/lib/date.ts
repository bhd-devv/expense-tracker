export function monthInputBounds(today: string) {
  const min = `${today.slice(0, 7)}-01`;
  const lastDay = new Date(`${min}T00:00:00Z`);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  return { min, max: lastDay.toISOString().slice(0, 10) };
}
