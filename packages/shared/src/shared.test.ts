import { expect, test } from "bun:test";
import { bookInputSchema, fold, normalizeIsbn } from "./index.ts";

test("fold ignores Turkish case and diacritics", () => {
  expect(fold("IŞIK Çağı")).toBe("isik cagi");
  expect(fold("İstanbul")).toBe(fold("istanbul"));
  expect(fold("Kürk  Mantolu")).toBe("kurk mantolu");
});

test("normalizeIsbn validates and converts to ISBN-13", () => {
  expect(normalizeIsbn("978-975-07-1853-3")).toBe("9789750718533");
  expect(normalizeIsbn("0-306-40615-2")).toBe("9780306406157");
  expect(normalizeIsbn("0-8044-2957-X")).toBe("9780804429573");
  expect(normalizeIsbn("9789750718534")).toBeNull();
  expect(normalizeIsbn("8690000000000")).toBeNull();
});

test("bookInputSchema turns blanks into nulls and rejects bad ISBNs", () => {
  const book = bookInputSchema.parse({ title: " 1984 ", publisher: "  ", coverUrl: "", isbn: "" });
  expect(book).toMatchObject({ title: "1984", publisher: null, coverUrl: null, isbn: null, authors: [] });
  expect(bookInputSchema.safeParse({ title: "x", isbn: "123" }).success).toBe(false);
  expect(bookInputSchema.safeParse({ title: "x", coverUrl: "javascript:alert(1)" }).success).toBe(false);
});
