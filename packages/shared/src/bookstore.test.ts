import { expect, test } from "bun:test";
import { parseStorePage } from "./index.ts";

const page = {
  title: "  Hayvan Çiftliği ",
  people: ["George Orwell (Yazar),", "Celâl Üster (Çevirmen)", "Biri (Çizer)"],
  details: [
    "Yayıncı \u200f : \u200e Can Yayınları; 12. baskı (1 Ocak 2020)",
    "Dil \u200f : \u200e Türkçe",
    "Karton Kapak \u200f : \u200e 1.152 sayfa",
    "ISBN-10 \u200f : \u200e 9750719387",
    "ISBN-13 \u200f : \u200e 978-9750719387",
  ],
  image: "https://m.media-amazon.com/images/I/x.jpg",
};
const parse = (changes = {}) => parseStorePage(JSON.stringify({ ...page, ...changes }));

test("reads a book from an Amazon page", () => {
  expect(parse()).toEqual({
    title: "Hayvan Çiftliği",
    originalTitle: null,
    authors: ["George Orwell"],
    translator: "Celâl Üster",
    publisher: "Can Yayınları",
    isbn: "9789750719387",
    language: "Türkçe",
    publishedYear: 2020,
    edition: 12,
    pageCount: 1152,
    coverUrl: "https://m.media-amazon.com/images/I/x.jpg",
  });
});

test("reads the newer layout, with the date on its own row", () => {
  const details = ["Yayıncı: Can Yayınları", "Yayınlanma Tarihi: 5 Mart 2019", "ISBN-10: 9750719387"];
  expect(parse({ details })).toMatchObject({
    publisher: "Can Yayınları",
    publishedYear: 2019,
    edition: null,
    isbn: "9789750719387",
  });
});

test("reads a Kitapyurdu page", () => {
  const book = parse({
    title: "Kıyamet Gösterisi (Ciltsiz)",
    people: ["Neil Gaiman, (Yazar)", "Terry Pratchett (Yazar)"],
    details: [
      "Yayınevi:İTHAKİ YAYINLARI",
      "Çevirmen: Niran Elçi",
      "Yayın Tarihi: 08.04.2021",
      "Orijinal Adı: Good Omens",
      "ISBN: 9786257650519",
      "Dil: TÜRKÇE",
      "Sayfa Sayısı: 448",
    ],
  });
  expect(book).toMatchObject({
    title: "Kıyamet Gösterisi",
    originalTitle: "Good Omens",
    authors: ["Neil Gaiman", "Terry Pratchett"],
    translator: "Niran Elçi",
    publisher: "İthaki Yayınları",
    isbn: "9786257650519",
    language: "Türkçe",
    publishedYear: 2021,
    pageCount: 448,
  });
  expect(parse({ details: ["Yayınevi: YKY"] })).toMatchObject({ publisher: "YKY" });
});

test("reads an idefix page, whose title starts with the publisher", () => {
  const details = ["Yayınevi:Can Yayınları", "ISBN:9789750719387", "Dil:Türkçe"];
  expect(parse({ title: "Can Yayınları Hayvan Çiftliği", people: ["George Orwell (Yazar)"], details })).toMatchObject({
    title: "Hayvan Çiftliği",
    publisher: "Can Yayınları",
    isbn: "9789750719387",
    language: "Türkçe",
  });
});

test("falls back to another contributor when no author is credited", () => {
  expect(parse({ people: ["Celâl Üster (Çevirmen)", "Ayşe Kaya (Derleyici)"] })).toMatchObject({
    authors: ["Ayşe Kaya"],
    translator: "Celâl Üster",
  });
  expect(parse({ people: ["Celâl Üster (Çevirmen)"] })).toMatchObject({ authors: [] });
});

test("leaves unknown fields blank and rejects anything else", () => {
  expect(parse({ people: [], details: [], image: "javascript:alert(1)" })).toMatchObject({
    authors: [],
    publisher: null,
    isbn: null,
    pageCount: null,
    coverUrl: null,
  });
  expect(parse({ title: " " })).toBeNull();
  expect(parse({ details: "x" })).toBeNull();
  expect(parseStorePage("not json")).toBeNull();
});
