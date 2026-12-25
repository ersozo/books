import { zValidator } from "@hono/zod-validator";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

const fail = (issues: { message: string }[]) => {
  throw new HTTPException(400, { message: issues[0]?.message ?? "Geçersiz istek" });
};

export const jsonBody = <T extends z.ZodType>(schema: T) =>
  zValidator("json", schema, (result) => {
    if (!result.success) fail(result.error.issues);
  });

export const query = <T extends z.ZodObject>(schema: T) =>
  zValidator("query", schema, (result) => {
    if (!result.success) fail(result.error.issues);
  });

export function idParam(c: Context): number {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1) throw new HTTPException(404, { message: "Bulunamadı" });
  return id;
}
