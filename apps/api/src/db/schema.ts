import { readingStatuses } from "@books/shared";
import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const createdAt = () => integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`);

export const users = sqliteTable("users", {
  id: integer().primaryKey({ autoIncrement: true }),
  username: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text({ enum: ["admin", "member"] }).notNull(),
});

export const sessions = sqliteTable("sessions", {
  /** SHA-256 of the cookie token, so a leaked database does not leak sessions. */
  tokenHash: text("token_hash").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
});

export const books = sqliteTable(
  "books",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    title: text().notNull(),
    originalTitle: text("original_title"),
    translator: text(),
    publisher: text(),
    /** ISBN-13. Not unique: a household may own several copies. */
    isbn: text(),
    language: text(),
    publishedYear: integer("published_year"),
    edition: integer(),
    pageCount: integer("page_count"),
    coverUrl: text("cover_url"),
    seriesName: text("series_name"),
    seriesVolume: integer("series_volume"),
    room: text(),
    bookcase: text(),
    shelf: text(),
    /** Derived with fold() on every write; see routes/books.ts. */
    searchText: text("search_text").notNull(),
    sortTitle: text("sort_title").notNull(),
    sortAuthor: text("sort_author").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("books_isbn_idx").on(t.isbn)],
);

export const authors = sqliteTable("authors", {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull().unique(),
});

export const bookAuthors = sqliteTable(
  "book_authors",
  {
    bookId: integer("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    authorId: integer("author_id")
      .notNull()
      .references(() => authors.id),
    position: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.bookId, t.authorId] }), index("book_authors_author_idx").on(t.authorId)],
);

export const genres = sqliteTable("genres", {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull().unique(),
});

export const bookGenres = sqliteTable(
  "book_genres",
  {
    bookId: integer("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    genreId: integer("genre_id")
      .notNull()
      .references(() => genres.id),
  },
  (t) => [primaryKey({ columns: [t.bookId, t.genreId] }), index("book_genres_genre_idx").on(t.genreId)],
);

/** Per-user reading state. A missing row means "unread". */
export const readings = sqliteTable(
  "readings",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bookId: integer("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    status: text({ enum: readingStatuses }).notNull(),
    startedAt: text("started_at"),
    finishedAt: text("finished_at"),
    rating: integer(),
    notes: text(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.bookId] }), index("readings_book_idx").on(t.bookId)],
);

export const loans = sqliteTable(
  "loans",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    bookId: integer("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    borrower: text().notNull(),
    lentAt: text("lent_at").notNull(),
    returnedAt: text("returned_at"),
  },
  (t) => [
    index("loans_book_idx").on(t.bookId),
    uniqueIndex("loans_one_open_per_book").on(t.bookId).where(sql`${t.returnedAt} is null`),
  ],
);
