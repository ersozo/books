import { join, resolve, sep } from "node:path";
import { type LookupResult, normalizeIsbn } from "@books/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { type AppEnv, requireUser } from "./auth.ts";
import type { Db } from "./db/index.ts";
import { books } from "./db/schema.ts";
import { lookupIsbn } from "./lookup.ts";
import { authRoutes } from "./routes/auth.ts";
import { bookRoutes } from "./routes/books.ts";
import { userRoutes } from "./routes/users.ts";

export function createApp(db: Db, options: { webDir?: string; lookup?: typeof lookupIsbn } = {}) {
  const lookup = options.lookup ?? lookupIsbn;
  const app = new Hono<AppEnv>();
  app.use(secureHeaders());
  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "Beklenmeyen bir hata oluştu" }, 500);
  });

  app.get("/api/health", (c) => c.json({ ok: true }));
  app.route("/api/auth", authRoutes(db));

  // Everything registered under /api below this line needs a session.
  app.use("/api/*", requireUser(db));
  app.route("/api/users", userRoutes(db));
  app.route("/api/books", bookRoutes(db));
  app.get("/api/lookup/:isbn", async (c) => {
    const isbn = normalizeIsbn(c.req.param("isbn"));
    if (!isbn) throw new HTTPException(400, { message: "ISBN geçersiz" });
    const existing = db.select({ id: books.id, title: books.title }).from(books).where(eq(books.isbn, isbn)).all();
    const result: LookupResult = { isbn, existing, ...(await lookup(isbn)) };
    return c.json(result);
  });
  app.all("/api/*", (c) => c.json({ error: "Bulunamadı" }, 404));

  if (options.webDir) {
    const root = resolve(options.webDir);
    app.get("*", async (c) => {
      const path = join(root, c.req.path);
      const file = Bun.file(path);
      if (path.startsWith(root + sep) && (await file.exists())) {
        // Vite puts a content hash in every name under /assets.
        const immutable = c.req.path.startsWith("/assets/");
        c.header("Cache-Control", immutable ? "public, max-age=31536000, immutable" : "no-cache");
        c.header("Content-Type", file.type);
        return c.body(file.stream());
      }
      if (c.req.path.startsWith("/assets/")) return c.notFound();
      return c.html(await Bun.file(join(root, "index.html")).text(), 200, { "Cache-Control": "no-cache" });
    });
  }
  return app;
}
