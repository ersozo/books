import { z } from "zod";
import { normalizeIsbn } from "./isbn.ts";
import type { BookInput } from "./schemas.ts";
import { fold } from "./text.ts";

/** Raw text the Amazon bookmarklet collects; it is untrusted, since it arrives in a URL. */
const amazonPageSchema = z.object({
  title: z.string().max(1000),
  /** "Name (Role)" for each contributor. */
  people: z.array(z.string().max(500)).max(50),
  /** "Label : value" for each product detail. */
  details: z.array(z.string().max(500)).max(100),
  image: z.string().max(2000).nullable(),
});

// Amazon puts invisible direction marks around the colons.
const clean = (text: string) =>
  text
    .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Turns the bookmarklet's JSON into form values, or null if it is not a book page. */
export function parseAmazonPage(json: string): Partial<BookInput> | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  const page = amazonPageSchema.safeParse(raw).data;
  const title = page && clean(page.title);
  if (!title) return null;

  const authors: string[] = [];
  const translators: string[] = [];
  const others: string[] = [];
  for (const person of page.people) {
    const [, name, role] = clean(person).match(/^([^(]+?)\s*(?:\((.*)\))?[\s,]*$/) ?? [];
    if (!name) continue;
    const kind = fold(role ?? "");
    if (/cevir|translator/.test(kind)) translators.push(name);
    else if (!kind || /yazar|author/.test(kind)) authors.push(name);
    else others.push(name);
  }
  // Anthologies may only credit an editor or compiler; that beats an empty author.
  if (!authors.length) authors.push(...others.slice(0, 1));

  const details = new Map<string, string>();
  for (const line of page.details.map(clean)) {
    const colon = line.indexOf(":");
    const label = fold(line.slice(0, Math.max(colon, 0)));
    const value = line.slice(colon + 1).trim();
    if (label && value && !details.has(label)) details.set(label, value);
  }
  const detail = (...labels: string[]) => labels.map((l) => details.get(l)).find(Boolean) ?? "";

  // "Can Yayınları; 12. baskı (1 Ocak 2020)"; the edition and the date are optional.
  const publisher = detail("yayinci", "yayinevi", "publisher");
  const edition = publisher.match(/(\d+)\. (?:baskı|basım)/i)?.[1];
  const date = detail("yayinlanma tarihi", "yayin tarihi", "publication date") || (publisher.match(/\(([^)]*)\)$/)?.[1] ?? "");
  const year = date.match(/\b(?:1[5-9]|20)\d{2}\b/)?.[0];
  // The label is the binding ("Karton Kapak", "Ciltli"), so the value is what identifies it.
  const pages = [...details.values()].map((v) => v.match(/^(\d[\d.]*) (?:sayfa|pages)$/i)?.[1]).find(Boolean);

  return {
    title,
    authors: [...new Set(authors)],
    translator: [...new Set(translators)].join(", ") || null,
    publisher: publisher.replace(/\s*\([^)]*\)$/, "").split(";")[0]!.trim() || null,
    isbn: normalizeIsbn(detail("isbn-13")) ?? normalizeIsbn(detail("isbn-10")),
    language: detail("dil", "language") || null,
    publishedYear: year ? Number(year) : null,
    edition: edition ? Number(edition) : null,
    pageCount: pages ? Number(pages.replaceAll(".", "")) : null,
    coverUrl: page.image?.startsWith("https://") ? page.image : null,
  };
}
