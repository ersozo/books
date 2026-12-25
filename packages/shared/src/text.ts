/**
 * Folds text for search and sorting: Turkish-aware lowercase, diacritics removed.
 * SQLite's LIKE/NOCASE only understand ASCII, so both the stored text and the
 * query go through this ("IŞIK", "ışık" and "isik" all become "isik").
 */
export function fold(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ı", "i")
    .replace(/\s+/g, " ")
    .trim();
}
