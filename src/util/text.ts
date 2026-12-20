/** Uppercase without diacritics, for alias and option matching (ČIARA → CIARA). */
export function normalizeName(text: string): string {
  return text.trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
}
