import {
  type BookDetail,
  type BookInput,
  type BookPage,
  type BookStats,
  type Facets,
  type GenreStats,
  type Reading,
  bookInputSchema,
  bookQuerySchema,
  bulkUpdateSchema,
  fold,
  loanInputSchema,
  loanReturnSchema,
  normalizeIsbn,
  readingInputSchema,
  statsQuerySchema,
} from "@books/shared";
import { type SQL, and, desc, eq, inArray, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "../auth.ts";
import type { Db } from "../db/index.ts";
import { authors, bookAuthors, bookGenres, books, genres, loans, readings } from "../db/schema.ts";
import { idParam, jsonBody, query } from "../validate.ts";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const UNREAD: Reading = { status: "unread", startedAt: null, finishedAt: null, rating: null, notes: null };

const byName = (a: string, b: string) => a.localeCompare(b, "tr");

function derivedColumns(b: BookInput) {
  const firstAuthor = b.authors[0]?.split(/\s+/) ?? [];
  const surnameFirst = [firstAuthor.at(-1), ...firstAuthor.slice(0, -1)].join(" ");
  return {
    searchText: fold(
      [b.title, b.originalTitle, ...b.authors, b.translator, b.publisher, b.seriesName, ...b.genres, b.isbn]
        .filter(Boolean)
        .join(" "),
    ),
    sortTitle: fold(b.title),
    sortAuthor: fold(surnameFirst),
  };
}

function setNames(tx: Tx, bookId: number, input: BookInput) {
  tx.delete(bookAuthors).where(eq(bookAuthors.bookId, bookId)).run();
  tx.delete(bookGenres).where(eq(bookGenres.bookId, bookId)).run();

  if (input.authors.length) {
    tx.insert(authors).values(input.authors.map((name) => ({ name }))).onConflictDoNothing().run();
    const ids = new Map(
      tx.select().from(authors).where(inArray(authors.name, input.authors)).all().map((a) => [a.name, a.id]),
    );
    tx.insert(bookAuthors)
      .values(input.authors.map((name, position) => ({ bookId, authorId: ids.get(name)!, position })))
      .run();
  }
  if (input.genres.length) {
    tx.insert(genres).values(input.genres.map((name) => ({ name }))).onConflictDoNothing().run();
    const rows = tx.select().from(genres).where(inArray(genres.name, input.genres)).all();
    tx.insert(bookGenres).values(rows.map((g) => ({ bookId, genreId: g.id }))).run();
  }
  pruneNames(tx);
}

/** Drops authors and genres no book uses, so suggestions stay free of old typos. */
function pruneNames(tx: Tx) {
  tx.run(sql`delete from authors where id not in (select author_id from book_authors)`);
  tx.run(sql`delete from genres where id not in (select genre_id from book_genres)`);
}

/** Adds a validated book with its names and derived columns; returns the new id. */
export function insertBook(tx: Tx, input: BookInput): number {
  const { authors: _a, genres: _g, ...columns } = input;
  const book = tx
    .insert(books)
    .values({ ...columns, ...derivedColumns(input) })
    .returning({ id: books.id })
    .get();
  setNames(tx, book.id, input);
  return book.id;
}

function updateBook(tx: Tx, id: number, input: BookInput) {
  const { authors: _a, genres: _g, ...columns } = input;
  tx.update(books).set({ ...columns, ...derivedColumns(input) }).where(eq(books.id, id)).run();
  setNames(tx, id, input);
}

export function bookRoutes(db: Db) {
  const notFound = () => new HTTPException(404, { message: "Kitap bulunamadı" });
  const assertExists = (id: number) => {
    if (!db.select({ id: books.id }).from(books).where(eq(books.id, id)).get()) throw notFound();
  };

  const authorsOf = (ids: number[]) => {
    const result = new Map<number, string[]>();
    const rows = db
      .select({ bookId: bookAuthors.bookId, name: authors.name })
      .from(bookAuthors)
      .innerJoin(authors, eq(authors.id, bookAuthors.authorId))
      .where(inArray(bookAuthors.bookId, ids))
      .orderBy(bookAuthors.position)
      .all();
    for (const r of rows) result.set(r.bookId, [...(result.get(r.bookId) ?? []), r.name]);
    return result;
  };

  const detail = (id: number, userId: number): BookDetail => {
    const row = db.select().from(books).where(eq(books.id, id)).get();
    if (!row) throw notFound();
    const { searchText, sortTitle, sortAuthor, createdAt, ...book } = row;
    const { status, startedAt, finishedAt, rating, notes } = readings;
    return {
      ...book,
      authors: authorsOf([id]).get(id) ?? [],
      genres: db
        .select({ name: genres.name })
        .from(bookGenres)
        .innerJoin(genres, eq(genres.id, bookGenres.genreId))
        .where(eq(bookGenres.bookId, id))
        .all()
        .map((g) => g.name)
        .sort(byName),
      reading:
        db
          .select({ status, startedAt, finishedAt, rating, notes })
          .from(readings)
          .where(and(eq(readings.bookId, id), eq(readings.userId, userId)))
          .get() ?? UNREAD,
      loans: db
        .select({ id: loans.id, borrower: loans.borrower, lentAt: loans.lentAt, returnedAt: loans.returnedAt })
        .from(loans)
        .where(eq(loans.bookId, id))
        .orderBy(desc(loans.lentAt), desc(loans.id))
        .all(),
    };
  };

  return new Hono<AppEnv>()
    .get("/", query(bookQuerySchema), (c) => {
      const { q, status, genre, noGenre, author, publisher, translator, series, room, noShelf, lent, sort, offset, limit } =
        c.req.valid("query");
      const myStatus = sql<Reading["status"]>`coalesce(${readings.status}, 'unread')`;

      const isbn = normalizeIsbn(q);
      const terms = isbn ? [isbn] : fold(q).split(" ").filter(Boolean);
      const where: (SQL | undefined)[] = terms.map((t) => sql`instr(${books.searchText}, ${t}) > 0`);
      if (status) where.push(sql`${myStatus} = ${status}`);
      if (author) {
        const written = db
          .select({ id: bookAuthors.bookId })
          .from(bookAuthors)
          .innerJoin(authors, eq(authors.id, bookAuthors.authorId))
          .where(eq(authors.name, author));
        where.push(inArray(books.id, written));
      }
      if (publisher) where.push(eq(books.publisher, publisher));
      if (translator) where.push(eq(books.translator, translator));
      if (series) where.push(eq(books.seriesName, series));
      if (room) where.push(eq(books.room, room));
      if (noShelf) where.push(isNull(books.shelf));
      if (lent) where.push(isNotNull(loans.id));
      if (noGenre) where.push(notInArray(books.id, db.select({ id: bookGenres.bookId }).from(bookGenres)));
      if (genre) {
        const tagged = db
          .select({ id: bookGenres.bookId })
          .from(bookGenres)
          .innerJoin(genres, eq(genres.id, bookGenres.genreId))
          .where(eq(genres.name, genre));
        where.push(inArray(books.id, tagged));
      }

      const order = {
        recent: [desc(books.id)],
        title: [books.sortTitle, books.id],
        // Books without an author go last.
        author: [sql`${books.sortAuthor} = ''`, books.sortAuthor, books.sortTitle, books.id],
        // The user's own rating; SQLite puts unrated books (null) last.
        rating: [desc(readings.rating), books.sortTitle, books.id],
      }[sort];

      const rows = db
        .select({
          id: books.id,
          title: books.title,
          coverUrl: books.coverUrl,
          status: myStatus,
          rating: readings.rating,
          lentTo: loans.borrower,
          total: sql<number>`count(*) over ()`,
        })
        .from(books)
        .leftJoin(readings, and(eq(readings.bookId, books.id), eq(readings.userId, c.var.user.id)))
        .leftJoin(loans, and(eq(loans.bookId, books.id), isNull(loans.returnedAt)))
        .where(and(...where))
        .orderBy(...order)
        .limit(limit)
        .offset(offset)
        .all();

      const names = authorsOf(rows.map((r) => r.id));
      const page: BookPage = {
        items: rows.map(({ total, ...r }) => ({ ...r, authors: names.get(r.id) ?? [] })),
        total: rows[0]?.total ?? 0,
      };
      return c.json(page);
    })
    .get("/facets", (c) => {
      const distinct = (column: SQLiteColumn) =>
        db
          .selectDistinct({ value: sql<string>`${column}` })
          .from(books)
          .where(isNotNull(column))
          .all()
          .map((r) => r.value)
          .sort(byName);
      const facets: Facets = {
        authors: db.select().from(authors).all().map((a) => a.name).sort(byName),
        genres: db.select().from(genres).all().map((g) => g.name).sort(byName),
        publishers: distinct(books.publisher),
        translators: distinct(books.translator),
        languages: distinct(books.language),
        series: distinct(books.seriesName),
        rooms: distinct(books.room),
        bookcases: distinct(books.bookcase),
        shelves: distinct(books.shelf),
      };
      return c.json(facets);
    })
    .get("/stats", query(statsQuerySchema), (c) => {
      const { year } = c.req.valid("query");
      const rows = db
        .select({
          status: sql<Reading["status"]>`coalesce(${readings.status}, 'unread')`,
          count: sql<number>`count(*)`,
          finished: sql<number>`count(case when substr(${readings.finishedAt}, 1, 4) = ${year} then 1 end)`,
        })
        .from(books)
        .leftJoin(readings, and(eq(readings.bookId, books.id), eq(readings.userId, c.var.user.id)))
        .groupBy(sql`1`)
        .all();
      const stats: BookStats = { total: 0, finishedInYear: 0, unread: 0, reading: 0, read: 0, abandoned: 0 };
      for (const { status, count, finished } of rows) {
        stats.total += count;
        stats[status] = count;
        // An abandoned book may have an end date too, but it was not finished.
        if (status === "read") stats.finishedInYear = finished;
      }
      return c.json(stats);
    })
    .get("/genre-stats", (c) => {
      const counts = db
        .select({ name: genres.name, count: sql<number>`count(*)` })
        .from(bookGenres)
        .innerJoin(genres, eq(genres.id, bookGenres.genreId))
        .groupBy(genres.id)
        .all();
      const tagged = db.select({ id: bookGenres.bookId }).from(bookGenres);
      const totals = db
        .select({
          total: sql<number>`count(*)`,
          withoutGenre: sql<number>`count(case when ${notInArray(books.id, tagged)} then 1 end)`,
        })
        .from(books)
        .get()!;
      const stats: GenreStats = {
        ...totals,
        genres: counts.sort((x, y) => y.count - x.count || byName(x.name, y.name)),
      };
      return c.json(stats);
    })
    .get("/:id", (c) => c.json(detail(idParam(c), c.var.user.id)))
    .post("/", jsonBody(bookInputSchema), (c) => {
      const input = c.req.valid("json");
      const id = db.transaction((tx) => insertBook(tx, input));
      return c.json(detail(id, c.var.user.id), 201);
    })
    .post("/bulk", jsonBody(bulkUpdateSchema), (c) => {
      const { ids, genres: added, clearPlace, ...location } = c.req.valid("json");
      const place = clearPlace
        ? location
        : Object.fromEntries(Object.entries(location).filter(([, value]) => value));
      const updated = db.transaction((tx) => {
        // Books deleted by someone else in the meantime are skipped.
        const existing = tx.select({ id: books.id }).from(books).where(inArray(books.id, ids)).all();
        for (const { id } of existing) {
          const { id: _id, reading: _r, loans: _l, ...book } = detail(id, c.var.user.id);
          updateBook(tx, id, { ...book, ...place, genres: [...new Set([...book.genres, ...added])] });
        }
        return existing.length;
      });
      return c.json({ updated });
    })
    .put("/:id", jsonBody(bookInputSchema), (c) => {
      const id = idParam(c);
      assertExists(id);
      const input = c.req.valid("json");
      db.transaction((tx) => updateBook(tx, id, input));
      return c.json(detail(id, c.var.user.id));
    })
    .delete("/:id", (c) => {
      const id = idParam(c);
      db.transaction((tx) => {
        tx.delete(books).where(eq(books.id, id)).run();
        pruneNames(tx);
      });
      return c.body(null, 204);
    })
    .put("/:id/reading", jsonBody(readingInputSchema), (c) => {
      const bookId = idParam(c);
      assertExists(bookId);
      const userId = c.var.user.id;
      const reading = c.req.valid("json");
      db.insert(readings)
        .values({ userId, bookId, ...reading })
        .onConflictDoUpdate({ target: [readings.userId, readings.bookId], set: reading })
        .run();
      return c.json(detail(bookId, userId));
    })
    .post("/:id/loans", jsonBody(loanInputSchema), (c) => {
      const bookId = idParam(c);
      assertExists(bookId);
      // The partial unique index allows a single open loan per book.
      const loan = db
        .insert(loans)
        .values({ bookId, ...c.req.valid("json") })
        .onConflictDoNothing()
        .returning({ id: loans.id })
        .get();
      if (!loan) throw new HTTPException(409, { message: "Bu kitap zaten ödünçte" });
      return c.json(detail(bookId, c.var.user.id), 201);
    })
    .post("/:id/return", jsonBody(loanReturnSchema), (c) => {
      const bookId = idParam(c);
      const { returnedAt } = c.req.valid("json");
      const open = db
        .select()
        .from(loans)
        .where(and(eq(loans.bookId, bookId), isNull(loans.returnedAt)))
        .get();
      if (!open) throw new HTTPException(409, { message: "Bu kitap ödünçte değil" });
      if (returnedAt < open.lentAt) {
        throw new HTTPException(400, { message: "İade tarihi veriliş tarihinden önce olamaz" });
      }
      db.update(loans).set({ returnedAt }).where(eq(loans.id, open.id)).run();
      return c.json(detail(bookId, c.var.user.id));
    });
}
