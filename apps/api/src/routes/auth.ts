import { type AuthStatus, loginSchema, newUserSchema } from "@books/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { currentUser, endSession, startSession } from "../auth.ts";
import type { Db } from "../db/index.ts";
import { users } from "../db/schema.ts";
import { jsonBody } from "../validate.ts";

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

export function authRoutes(db: Db) {
  const failures = new Map<string, { count: number; resetAt: number }>();
  const hasUsers = () => db.select({ id: users.id }).from(users).limit(1).get() !== undefined;
  // Verified against when the username is unknown, so response time does not reveal it.
  const dummyHash = Bun.password.hash("dummy");

  return new Hono()
    .get("/status", (c) => {
      const status: AuthStatus = { needsSetup: !hasUsers(), user: currentUser(c, db) };
      return c.json(status);
    })
    .post("/setup", jsonBody(newUserSchema), async (c) => {
      const { password, ...input } = c.req.valid("json");
      const passwordHash = await Bun.password.hash(password);
      // No await between the check and the insert: only one request can win.
      if (hasUsers()) throw new HTTPException(409, { message: "Kurulum zaten yapılmış" });
      const user = db
        .insert(users)
        .values({ ...input, passwordHash, role: "admin" })
        .returning({ id: users.id })
        .get();
      startSession(c, db, user.id);
      return c.body(null, 204);
    })
    .post("/login", jsonBody(loginSchema), async (c) => {
      const { username, password } = c.req.valid("json");
      const now = Date.now();
      for (const [key, entry] of failures) if (entry.resetAt < now) failures.delete(key);
      const entry = failures.get(username) ?? { count: 0, resetAt: now + WINDOW_MS };
      if (entry.count >= MAX_FAILURES) {
        throw new HTTPException(429, { message: "Çok fazla hatalı deneme. 15 dakika sonra tekrar dene" });
      }
      // Count before the slow hash check so parallel guesses cannot slip through.
      entry.count++;
      failures.set(username, entry);

      const user = db.select().from(users).where(eq(users.username, username)).get();
      const ok = await Bun.password.verify(password, user?.passwordHash ?? (await dummyHash));
      if (!user || !ok) throw new HTTPException(401, { message: "Kullanıcı adı veya parola hatalı" });
      failures.delete(username);
      startSession(c, db, user.id);
      return c.body(null, 204);
    })
    .post("/logout", (c) => {
      endSession(c, db);
      return c.body(null, 204);
    });
}
