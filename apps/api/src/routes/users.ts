import { newUserSchema, passwordChangeSchema } from "@books/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { type AppEnv, endOtherSessions, publicUser, requireAdmin } from "../auth.ts";
import type { Db } from "../db/index.ts";
import { users } from "../db/schema.ts";
import { idParam, jsonBody } from "../validate.ts";

export function userRoutes(db: Db) {
  return new Hono<AppEnv>()
    .put("/me/password", jsonBody(passwordChangeSchema), async (c) => {
      const { currentPassword, password } = c.req.valid("json");
      const id = c.var.user.id;
      const row = db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, id)).get();
      if (!row || !(await Bun.password.verify(currentPassword, row.hash))) {
        throw new HTTPException(400, { message: "Mevcut parola hatalı" });
      }
      const passwordHash = await Bun.password.hash(password);
      db.update(users).set({ passwordHash }).where(eq(users.id, id)).run();
      endOtherSessions(c, db, id);
      return c.body(null, 204);
    })
    .use(requireAdmin)
    .get("/", (c) => c.json(db.select(publicUser).from(users).orderBy(users.id).all()))
    .post("/", jsonBody(newUserSchema), async (c) => {
      const { password, ...input } = c.req.valid("json");
      const passwordHash = await Bun.password.hash(password);
      const user = db
        .insert(users)
        .values({ ...input, passwordHash, role: "member" })
        .onConflictDoNothing()
        .returning(publicUser)
        .get();
      if (!user) throw new HTTPException(409, { message: "Bu kullanıcı adı alınmış" });
      return c.json(user, 201);
    })
    .delete("/:id", (c) => {
      const id = idParam(c);
      if (id === c.var.user.id) throw new HTTPException(400, { message: "Kendi hesabını silemezsin" });
      db.delete(users).where(eq(users.id, id)).run();
      return c.body(null, 204);
    });
}
