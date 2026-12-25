import type { User } from "@books/shared";
import { and, eq, gt, lt, ne } from "drizzle-orm";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { Db } from "./db/index.ts";
import { sessions, users } from "./db/schema.ts";

export type AppEnv = { Variables: { user: User } };

const COOKIE = "books_session";
const SESSION_SECONDS = 60 * 60 * 24 * 90;

const hashToken = (token: string) => new Bun.CryptoHasher("sha256").update(token).digest("hex");

export const publicUser = { id: users.id, username: users.username, name: users.name, role: users.role };

export function startSession(c: Context, db: Db, userId: number) {
  const token = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const now = Date.now();
  db.delete(sessions).where(lt(sessions.expiresAt, new Date(now))).run();
  db.insert(sessions)
    .values({ tokenHash: hashToken(token), userId, expiresAt: new Date(now + SESSION_SECONDS * 1000) })
    .run();
  // Secure only when the client really is on HTTPS, so plain http://<lan-ip> still works.
  const secure = (c.req.header("x-forwarded-proto") ?? new URL(c.req.url).protocol).startsWith("https");
  setCookie(c, COOKIE, token, { httpOnly: true, sameSite: "Lax", secure, path: "/", maxAge: SESSION_SECONDS });
}

export function endSession(c: Context, db: Db) {
  const token = getCookie(c, COOKIE);
  if (token) db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token))).run();
  deleteCookie(c, COOKIE, { path: "/" });
}

export function endOtherSessions(c: Context, db: Db, userId: number) {
  const current = hashToken(getCookie(c, COOKIE) ?? "");
  db.delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, current)))
    .run();
}

export function currentUser(c: Context, db: Db): User | null {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  return (
    db
      .select(publicUser)
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())))
      .get() ?? null
  );
}

export const requireUser = (db: Db) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const user = currentUser(c, db);
    if (!user) throw new HTTPException(401, { message: "Oturum açman gerekiyor" });
    c.set("user", user);
    await next();
  });

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  if (c.var.user.role !== "admin") throw new HTTPException(403, { message: "Bu işlem için yönetici olmalısın" });
  await next();
});
