export function formatEntryDescription(description: string) {
  return description.replace(/\p{L}/u, (letter) => letter.toUpperCase());
}
