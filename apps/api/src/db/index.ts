import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import * as schema from "./schema.ts";

export const databasePath = process.env.DATABASE_PATH ?? join(import.meta.dir, "../../data/books.sqlite");

/** Opens the database and applies pending migrations. Pass ":memory:" in tests. */
export function openDb(path = databasePath) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path, { create: true, strict: true });
  sqlite.run("PRAGMA journal_mode = WAL");
  sqlite.run("PRAGMA busy_timeout = 5000");

  const db = drizzle(sqlite, { schema });
  // SQLite migrations may rebuild tables; with foreign keys on, dropping the old
  // table would cascade-delete its children. Enable them only afterwards.
  sqlite.run("PRAGMA foreign_keys = OFF");
  migrate(db, { migrationsFolder: join(import.meta.dir, "../../drizzle") });
  sqlite.run("PRAGMA foreign_keys = ON");
  return db;
}

export type Db = ReturnType<typeof openDb>;
