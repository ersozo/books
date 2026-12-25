// Adds books from a spreadsheet export: bun run import <file.csv> [--kaydet]
// Without --kaydet it only prints what would happen.
import { type BookInput, bookInputSchema, fold } from "@books/shared";
import { asc, eq } from "drizzle-orm";
import { type Db, openDb } from "./db/index.ts";
import { authors, bookAuthors, books } from "./db/schema.ts";
import { insertBook } from "./routes/books.ts";

/** Reads comma-separated text with quoted fields (RFC 4180). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    rows.push([...row, field]);
    row = [];
    field = "";
  };
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (quoted) {
      if (c !== '"') field += c;
      else if (source[i + 1] === '"') field += source[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") endRow();
    else field += c;
  }
  if (field || row.length) endRow();
  return rows;
}

const clean = (text = "") => text.replace(/\s+/g, " ").trim();
const words = (name: string) => name.split(" ").length;

/** Splits an author cell into names; "H.P.Lovecraft" and "H. P. Lovecraft" come out the same. */
export function parseAuthors(cell: string): string[] {
  const text = clean(cell)
    .replace(/\s*\.{2,}$/, "")
    .replace(/\.(?=\p{L})/gu, ". ");
  const names = text
    .split(/\s*,(?!\s*Jr\b)\s*|\s+\/\s+/)
    .flatMap((part) => {
      // "Arkadi & Boris Strugatski": the first name shares the surname of the last.
      const pair = part.split(/\s*&\s*/);
      const surname = pair.at(-1)!.split(" ").at(-1);
      return pair.map((name) => (pair.length > 1 && words(name) === 1 ? `${name} ${surname}` : name));
    })
    .flatMap((part) => {
      // A spaced dash separates full names, but also occurs inside "Aderin - Pocock".
      const sides = part.split(" - ");
      return sides.every((side) => words(side) > 1) ? sides : [part.replaceAll(" - ", "-")];
    });
  return names.filter((name) => /\p{L}/u.test(name));
}

/** Picks the most frequent spelling for names that differ only in case, accents, spaces or dots. */
function commonSpellings(names: string[]) {
  const key = (name: string) => fold(name).replace(/[\s.]/g, "");
  const counts = new Map<string, Map<string, number>>();
  for (const name of names) {
    const spellings = counts.get(key(name)) ?? new Map<string, number>();
    counts.set(key(name), spellings.set(name, (spellings.get(name) ?? 0) + 1));
  }
  const best = new Map([...counts].map(([k, s]) => [k, [...s].sort((a, b) => b[1] - a[1])[0]![0]]));
  const merged = [...counts]
    .filter(([, s]) => s.size > 1)
    .map(([k, s]) => `${[...s.keys()].filter((n) => n !== best.get(k)).join(", ")} → ${best.get(k)}`);
  return { pick: (name: string) => best.get(key(name)) ?? name, merged };
}

const identity = (b: Pick<BookInput, "title" | "authors" | "publisher">) =>
  JSON.stringify([fold(b.title), b.authors.map(fold), fold(b.publisher ?? "")]);

type Line = { line: number; book: BookInput };

/** Turns the file into books to add, leaving out those already in the library or repeated in the file. */
export function planImport(db: Db, csv: string) {
  const [header = [], ...rows] = parseCsv(csv);
  const columns = header.map((h) => fold(h));
  const column = (name: string) => columns.indexOf(fold(name));
  const [title, author, publisher, genre] = ["Eser", "Yazar", "Yayınevi", "Tür"].map(column) as [number, number, number, number];
  if (title < 0) throw new Error("İlk satırda “Eser” başlığı bulunamadı. Dosya virgülle ayrılmış CSV olmalı.");

  const raw = rows
    // Line numbers match the rows of the spreadsheet.
    .map((cells, i) => {
      const authorCell = clean(cells[author]);
      const translator = /^(.+?)\s*\(çevirmen\)$/i.exec(authorCell)?.[1] ?? null;
      return {
        line: i + 2,
        authorCell,
        title: clean(cells[title]),
        authors: translator ? [] : parseAuthors(authorCell),
        translator,
        publisher: clean(cells[publisher]),
        genres: clean(cells[genre]).split(/\s*,\s*/).filter(Boolean),
        blank: cells.every((cell) => !cell.trim()),
      };
    })
    .filter((r) => !r.blank);
  const authorNames = commonSpellings(raw.flatMap((r) => r.authors));
  const publisherNames = commonSpellings(raw.map((r) => r.publisher).filter(Boolean));

  const linked = db
    .select({ bookId: bookAuthors.bookId, name: authors.name })
    .from(bookAuthors)
    .innerJoin(authors, eq(authors.id, bookAuthors.authorId))
    .orderBy(asc(bookAuthors.position))
    .all();
  const namesOf = Map.groupBy(linked, (r) => r.bookId);
  const seen = new Map<string, string>();
  for (const b of db.select({ id: books.id, title: books.title, publisher: books.publisher }).from(books).all()) {
    seen.set(identity({ ...b, authors: (namesOf.get(b.id) ?? []).map((r) => r.name) }), "kitaplıkta var");
  }

  const add: Line[] = [];
  const skipped: (Line & { reason: string })[] = [];
  const errors: string[] = [];
  for (const { line, authorCell, blank, ...row } of raw) {
    const parsed = bookInputSchema.safeParse({
      ...row,
      authors: row.authors.map(authorNames.pick),
      publisher: publisherNames.pick(row.publisher),
    });
    if (!parsed.success) {
      errors.push(`${line}. satır: ${parsed.error.issues.map((i) => i.message).join(", ")}`);
      continue;
    }
    const book = parsed.data;
    const reason = seen.get(identity(book));
    if (reason) {
      skipped.push({ line, book, reason });
      continue;
    }
    seen.set(identity(book), `${line}. satırla aynı`);
    add.push({ line, book });
  }
  return {
    add,
    skipped,
    errors,
    merged: [...authorNames.merged, ...publisherNames.merged],
    // Cells split on something other than a comma are guesses worth a look.
    guessed: raw
      .filter((r) => r.translator || /&| - |\/|\.\.|, Jr/.test(r.authorCell))
      .map((r) => `${r.line}. satır: ${r.authorCell} → ${r.translator ? `çevirmen: ${r.translator}` : r.authors.join(" | ")}`),
  };
}

export function importBooks(db: Db, lines: Line[]) {
  db.transaction((tx) => {
    for (const { book } of lines) insertBook(tx, book);
  });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  const unknown = args.find((a) => a.startsWith("--") && a !== "--kaydet");
  if (!file || unknown) {
    console.error("Kullanım: bun run import <dosya.csv> [--kaydet]");
    process.exit(1);
  }
  const db = openDb();
  const plan = planImport(db, await Bun.file(file).text());
  const list = (heading: string, items: string[]) => {
    if (items.length) console.log(`\n${heading} (${items.length})\n${items.map((i) => `  ${i}`).join("\n")}`);
  };
  const missing = (test: (b: BookInput) => boolean) => plan.add.filter(({ book }) => test(book)).length;

  list("Birleştirilen yazımlar", plan.merged);
  list("Tahminle ayrılan yazarlar", plan.guessed);
  list(
    "Atlanacak",
    plan.skipped.map(({ line, book, reason }) => `${line}. satır: ${book.title} (${book.authors.join(", ")}): ${reason}`),
  );
  list("Hatalı satırlar", plan.errors);
  console.log(
    `\nEklenecek: ${plan.add.length} kitap. Yazarı boş: ${missing((b) => !b.authors.length)}, yayınevi boş: ${missing((b) => !b.publisher)}, türü boş: ${missing((b) => !b.genres.length)}.`,
  );

  if (plan.errors.length) {
    console.error("Hatalı satırları düzeltip tekrar dene. Hiçbir şey eklenmedi.");
    process.exit(1);
  }
  if (args.includes("--kaydet")) {
    importBooks(db, plan.add);
    console.log(`${plan.add.length} kitap eklendi.`);
  } else {
    console.log("Bu bir önizleme, hiçbir şey eklenmedi. Eklemek için komutun sonuna --kaydet yaz.");
  }
}
