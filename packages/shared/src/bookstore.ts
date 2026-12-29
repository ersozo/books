import { z } from "zod";
import { normalizeIsbn } from "./isbn.ts";
import type { BookInput } from "./schemas.ts";
import { fold } from "./text.ts";

/** Raw text the bookmarklet collects on a bookstore page; it is untrusted, since it arrives in a URL. */
const storePageSchema = z.object({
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

// Kitapyurdu writes publishers and languages in capitals; short ones may be acronyms (YKY).
const uncapitalize = (text: string) =>
  text.length > 4 && text === text.toLocaleUpperCase("tr")
    ? text.toLocaleLowerCase("tr").replace(/(^|[\s-])(\p{L})/gu, (_, gap, letter) => gap + letter.toLocaleUpperCase("tr"))
    : text;

/** Turns the bookmarklet's JSON into form values, or null if it is not a book page. */
export function parseStorePage(json: string): Partial<BookInput> | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  const page = storePageSchema.safeParse(raw).data;
  if (!page || !clean(page.title)) return null;

  const authors: string[] = [];
  const translators: string[] = [];
  const others: string[] = [];
  for (const person of page.people) {
    const [, name, role] = clean(person).match(/^([^(]+?)[\s,]*(?:\((.*)\))?[\s,]*$/) ?? [];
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
  const publisherLine = detail("yayinci", "yayinevi", "publisher");
  const edition = (publisherLine.match(/(\d+)\. (?:baskı|basım)/i) ?? detail("baski sayisi").match(/^(\d+)/))?.[1];
  const date = detail("yayinlanma tarihi", "yayin tarihi", "publication date") || (publisherLine.match(/\(([^)]*)\)$/)?.[1] ?? "");
  const year = date.match(/\b(?:1[5-9]|20)\d{2}\b/)?.[0];
  // The label is the binding ("Karton Kapak", "Ciltli"), so the value is what identifies it.
  const pages =
    detail("sayfa sayisi").match(/^\d+/)?.[0] ??
    [...details.values()].map((v) => v.match(/^(\d[\d.]*) (?:sayfa|pages)$/i)?.[1]).find(Boolean);

  const publisher = uncapitalize(publisherLine.replace(/\s*\([^)]*\)$/, "").split(";")[0]!.trim());
  // Kitapyurdu appends the binding to the title and idefix puts the publisher in front of it.
  let title = clean(page.title).replace(/ \((?:ciltli|ciltsiz|karton kapak)[^)]*\)$/i, "");
  if (publisher && title.startsWith(`${publisher} `)) title = title.slice(publisher.length + 1);

  return {
    title,
    originalTitle: detail("orijinal adi") || null,
    authors: [...new Set(authors)],
    translator: [...new Set(translators)].join(", ") || detail("cevirmen") || null,
    publisher: publisher || null,
    isbn: normalizeIsbn(detail("isbn-13", "isbn")) ?? normalizeIsbn(detail("isbn-10")),
    language: uncapitalize(detail("dil", "language")) || null,
    publishedYear: year ? Number(year) : null,
    edition: edition ? Number(edition) : null,
    pageCount: pages ? Number(pages.replaceAll(".", "")) : null,
    coverUrl: page.image?.startsWith("https://") ? page.image : null,
  };
}
