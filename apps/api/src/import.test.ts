import { expect, test } from "bun:test";
import { openDb } from "./db/index.ts";
import { books } from "./db/schema.ts";
import { importBooks, parseAuthors, parseCsv, planImport } from "./import.ts";

test("CSV fields may hold commas, quotes and line breaks", () => {
  expect(parseCsv('\uFEFFa,"b, ""c"""\r\n"x\r\ny",\r\n')).toEqual([["a", 'b, "c"'], ["x\ny", ""]]);
});

test("author cells are split into names", () => {
  expect(parseAuthors("Karl Marx,  Friedrich Engels")).toEqual(["Karl Marx", "Friedrich Engels"]);
  expect(parseAuthors("Walter M. Miller, Jr.")).toEqual(["Walter M. Miller, Jr."]);
  expect(parseAuthors("Arkadi & Boris Strugatski")).toEqual(["Arkadi Strugatski", "Boris Strugatski"]);
  expect(parseAuthors("Alice James - Emily Bone")).toEqual(["Alice James", "Emily Bone"]);
  expect(parseAuthors("Maggie Aderin - Pocock")).toEqual(["Maggie Aderin-Pocock"]);
  expect(parseAuthors("J.Cocteau, I.Babel...")).toEqual(["J. Cocteau", "I. Babel"]);
  expect(parseAuthors("?")).toEqual([]);
});

test("an import can be repeated and keeps different editions", () => {
  const db = openDb(":memory:");
  const csv = [
    "Eser,Yazar,Yayınevi,Tür",
    "Suç ve Ceza,F.M.Dostoyevski,Can,Roman",
    "Suç ve Ceza,F. M. Dostoyevski,İthaki,",
    "SUÇ VE CEZA,F.M. Dostoyevski,Ithaki,",
    ",,,",
    "Işık,,İthaki,",
  ].join("\n");
  const plan = planImport(db, csv);
  expect(plan.add.map((l) => l.line)).toEqual([2, 3, 6]);
  expect(plan.skipped.map((l) => [l.line, l.reason])).toEqual([[4, "3. satırla aynı"]]);
  importBooks(db, plan.add);
  expect(db.select().from(books).all().map((b) => b.sortTitle)).toEqual(["suc ve ceza", "suc ve ceza", "isik"]);
  expect(planImport(db, csv).add).toEqual([]);
  expect(planImport(db, "Eser,Yazar\n,Biri").errors).toHaveLength(1);
});
