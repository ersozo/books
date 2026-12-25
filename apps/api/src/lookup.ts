import type { BookInput } from "@books/shared";

type Draft = Partial<BookInput>;
type Source = (isbn: string) => Promise<Draft | null>;

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res.json();
}

const year = (date: unknown) => {
  const match = String(date ?? "").match(/\b(1[0-9]|20)\d{2}\b/);
  return match ? Number(match[0]) : null;
};

const openLibrary: Source = async (isbn) => {
  const key = `ISBN:${isbn}`;
  const data = await getJson(`https://openlibrary.org/api/books?bibkeys=${key}&format=json&jscmd=data`);
  const book = data[key];
  if (!book?.title) return null;
  // Records without a cover may still link to a placeholder id: /b/id/-1-L.jpg.
  const cover: string | null = book.cover?.large ?? null;
  // Subjects are skipped: they are long, noisy and in English.
  return {
    title: book.title,
    authors: (book.authors ?? []).map((a: any) => a.name),
    publisher: book.publishers?.[0]?.name ?? null,
    publishedYear: year(book.publish_date),
    pageCount: book.number_of_pages ?? null,
    coverUrl: cover?.includes("/-1-") ? null : cover,
  };
};

const googleBooks =
  (apiKey: string): Source =>
  async (isbn) => {
    const data = await getJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&key=${apiKey}`);
    const info = data.items?.[0]?.volumeInfo;
    if (!info?.title) return null;
    return {
      title: info.title,
      authors: info.authors ?? [],
      publisher: info.publisher ?? null,
      publishedYear: year(info.publishedDate),
      pageCount: info.pageCount || null,
      coverUrl: info.imageLinks?.thumbnail?.replace(/^http:/, "https:") ?? null,
    };
  };

/** Merges sources field by field; earlier sources win, later ones fill the gaps. */
export async function lookupIsbn(isbn: string): Promise<{ found: Draft | null; unavailable: boolean }> {
  const sources = [openLibrary];
  // Google rejects keyless requests (its anonymous daily quota is 0).
  if (process.env.GOOGLE_BOOKS_API_KEY) sources.push(googleBooks(process.env.GOOGLE_BOOKS_API_KEY));

  const results = await Promise.allSettled(sources.map((source) => source(isbn)));
  let found: Draft | null = null;
  let failed = false;
  for (const result of results) {
    if (result.status === "rejected") {
      failed = true;
      console.warn("ISBN lookup failed:", result.reason?.message);
    } else if (result.value) {
      const filled = Object.entries(result.value).filter(([, v]) => (Array.isArray(v) ? v.length : v));
      found = { ...Object.fromEntries(filled), ...(found ?? {}) };
    }
  }
  return { found, unavailable: !found && failed };
}
