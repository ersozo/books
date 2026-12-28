import { z } from "zod";
import { normalizeIsbn } from "./isbn.ts";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .default(null);

const optionalInt = (min: number, max: number) =>
  z.number().int().min(min).max(max).nullable().default(null);

const nameList = z
  .array(z.string().trim().min(1).max(200))
  .max(30)
  .default([])
  .transform((names) => [...new Set(names)]);

const optionalDate = z.iso.date().nullable().default(null);

export const bookInputSchema = z.object({
  title: z.string().trim().min(1, "Eser adı gerekli").max(500),
  originalTitle: optionalText(500),
  authors: nameList,
  translator: optionalText(200),
  publisher: optionalText(200),
  genres: nameList,
  isbn: z
    .string()
    .trim()
    .nullable()
    .default(null)
    .transform((value, ctx) => {
      if (!value) return null;
      const isbn = normalizeIsbn(value);
      if (!isbn) {
        ctx.addIssue({ code: "custom", message: "ISBN geçersiz" });
        return z.NEVER;
      }
      return isbn;
    }),
  language: optionalText(50),
  publishedYear: optionalInt(1000, 2100),
  edition: optionalInt(1, 9999),
  pageCount: optionalInt(1, 100_000),
  coverUrl: z
    .union([z.literal(""), z.url({ protocol: /^https$/, error: "Kapak adresi https ile başlamalı" })])
    .nullable()
    .default(null)
    .transform((v) => v || null),
  seriesName: optionalText(200),
  seriesVolume: optionalInt(0, 9999),
  room: optionalText(100),
  bookcase: optionalText(100),
  shelf: optionalText(100),
});
export type BookInput = z.output<typeof bookInputSchema>;

/**
 * Changes many books at once: genres are added, blank location fields are left as they are.
 * With `clearPlace` the old location is dropped first, so blank fields end up empty.
 */
export const bulkUpdateSchema = z
  .object({
    ids: z.array(z.number().int().positive()).min(1, "Kitap seç").max(5000),
    genres: nameList,
    room: optionalText(100),
    bookcase: optionalText(100),
    shelf: optionalText(100),
    clearPlace: z.boolean().default(false),
  })
  .refine((b) => b.genres.length || b.room || b.bookcase || b.shelf || b.clearPlace, {
    message: "Bir tür veya yer yaz",
  });
export type BulkUpdate = z.output<typeof bulkUpdateSchema>;

export const readingStatuses = ["unread", "reading", "read", "abandoned"] as const;
export type ReadingStatus = (typeof readingStatuses)[number];

export const readingInputSchema = z
  .object({
    status: z.enum(readingStatuses),
    startedAt: optionalDate,
    finishedAt: optionalDate,
    rating: optionalInt(1, 5),
    notes: optionalText(10_000),
  })
  .refine((r) => !r.startedAt || !r.finishedAt || r.startedAt <= r.finishedAt, {
    message: "Bitiş tarihi başlangıçtan önce olamaz",
    path: ["finishedAt"],
  });
export type Reading = z.output<typeof readingInputSchema>;

export const loanInputSchema = z.object({
  borrower: z.string().trim().min(1, "Kime verildiğini yaz").max(200),
  lentAt: z.iso.date(),
});
export const loanReturnSchema = z.object({ returnedAt: z.iso.date() });
export type Loan = {
  id: number;
  borrower: string;
  lentAt: string;
  returnedAt: string | null;
};

export const bookSorts = ["recent", "title", "author", "rating"] as const;
export const bookQuerySchema = z.object({
  q: z.string().max(200).default(""),
  status: z.enum(readingStatuses).optional(),
  genre: z.string().optional(),
  /** Only books without any genre. */
  noGenre: z.literal("1").optional(),
  author: z.string().optional(),
  publisher: z.string().optional(),
  translator: z.string().optional(),
  series: z.string().optional(),
  room: z.string().optional(),
  /** Only books without a shelf, even if their room or bookcase is known. */
  noShelf: z.literal("1").optional(),
  lent: z.literal("1").optional(),
  sort: z.enum(bookSorts).default("recent"),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(48),
});

export type BookSummary = {
  id: number;
  title: string;
  authors: string[];
  coverUrl: string | null;
  /** Reading status of the requesting user, not of the household. */
  status: ReadingStatus;
  /** Rating by the requesting user. */
  rating: number | null;
  lentTo: string | null;
};
export type BookPage = { items: BookSummary[]; total: number };
export type BookDetail = BookInput & { id: number; reading: Reading; loans: Loan[] };

/** The client sends the year, since the server may be in another time zone. */
export const statsQuerySchema = z.object({ year: z.string().regex(/^\d{4}$/, "Geçersiz yıl") });

/** The household's book count and the requesting user's own reading counts. */
export type BookStats = { total: number; finishedInYear: number } & Record<ReadingStatus, number>;

/** Book counts of the whole library, largest genre first. A book counts once in each of its genres. */
export type GenreStats = { total: number; withoutGenre: number; genres: { name: string; count: number }[] };

/** Values already in use, offered as suggestions and filters. */
export type Facets = {
  authors: string[];
  genres: string[];
  publishers: string[];
  translators: string[];
  languages: string[];
  series: string[];
  rooms: string[];
  bookcases: string[];
  shelves: string[];
};

export type LookupResult = {
  isbn: string;
  /** Copies with this ISBN already in the library. */
  existing: { id: number; title: string }[];
  found: Partial<BookInput> | null;
  /** True when no result was found and at least one source could not be reached. */
  unavailable: boolean;
};

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{2,40}$/, "Kullanıcı adı 2-40 karakter; harf (a-z), rakam, nokta, tire");
const password = z.string().min(8, "Parola en az 8 karakter olmalı").max(200);

export const loginSchema = z.object({ username: z.string().trim().toLowerCase(), password: z.string().max(200) });
export const newUserSchema = z.object({
  username,
  name: z.string().trim().min(1, "Ad gerekli").max(100),
  password,
});
export const passwordChangeSchema = z.object({ currentPassword: z.string().max(200), password });

export type User = { id: number; username: string; name: string; role: "admin" | "member" };
export type AuthStatus = { needsSetup: boolean; user: User | null };
