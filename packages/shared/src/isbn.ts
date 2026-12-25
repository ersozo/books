function checkDigit13(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}

function isValid10(isbn: string): boolean {
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (isbn[i] === "X" ? 10 : Number(isbn[i])) * (10 - i);
  return sum % 11 === 0;
}

/** Returns the canonical ISBN-13 (digits only), or null if the input is not a valid ISBN. */
export function normalizeIsbn(input: string): string | null {
  const isbn = input.replace(/[\s-]/g, "").toUpperCase();
  if (/^97[89]\d{10}$/.test(isbn)) {
    return checkDigit13(isbn.slice(0, 12)) === isbn[12] ? isbn : null;
  }
  if (/^\d{9}[\dX]$/.test(isbn) && isValid10(isbn)) {
    const first12 = `978${isbn.slice(0, 9)}`;
    return first12 + checkDigit13(first12);
  }
  return null;
}
