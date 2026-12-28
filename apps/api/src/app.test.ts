import { beforeEach, expect, test } from "bun:test";
import { createApp } from "./app.ts";
import { openDb } from "./db/index.ts";

let app: ReturnType<typeof createApp>;

beforeEach(() => {
  app = createApp(openDb(":memory:"), {
    lookup: async () => ({ found: { title: "1984" }, unavailable: false }),
  });
});

/** A client that keeps its own session cookie. */
function client() {
  let cookie = "";
  return async (method: string, path: string, body?: unknown) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
}

async function admin() {
  const call = client();
  await call("POST", "/auth/setup", { username: "ayse", name: "Ayşe", password: "parola123" });
  return call;
}

async function member(adminCall: ReturnType<typeof client>) {
  await adminCall("POST", "/users", { username: "can", name: "Can", password: "parola456" });
  const call = client();
  await call("POST", "/auth/login", { username: "can", password: "parola456" });
  return call;
}

const madonna = {
  title: "Kürk Mantolu Madonna",
  authors: ["Sabahattin Ali"],
  genres: ["Roman"],
  isbn: "978-975-363-802-9",
  room: "Salon",
};

test("setup runs once and the API needs a session", async () => {
  expect((await client()("GET", "/books")).status).toBe(401);
  expect((await client()("GET", "/auth/status")).body).toEqual({ needsSetup: true, user: null });
  const call = await admin();
  expect((await call("GET", "/auth/status")).body.user.role).toBe("admin");
  const again = await client()("POST", "/auth/setup", { username: "eve", name: "Eve", password: "parola123" });
  expect(again.status).toBe(409);
  await call("POST", "/auth/logout");
  expect((await call("GET", "/books")).status).toBe(401);
});

test("repeated failed logins are blocked", async () => {
  await admin();
  const call = client();
  const attempts = Array.from({ length: 10 }, () => call("POST", "/auth/login", { username: "ayse", password: "x" }));
  expect((await Promise.all(attempts)).every((r) => r.status === 401)).toBe(true);
  expect((await call("POST", "/auth/login", { username: "ayse", password: "parola123" })).status).toBe(429);
});

test("only admins manage users, and removing one ends their session", async () => {
  const ayse = await admin();
  const can = await member(ayse);
  expect((await can("GET", "/users")).status).toBe(403);
  const id = (await can("GET", "/auth/status")).body.user.id;
  expect((await ayse("DELETE", `/users/${id}`)).status).toBe(204);
  expect((await can("GET", "/books")).status).toBe(401);
});

test("books are found by Turkish-insensitive text, ISBN and filters", async () => {
  const call = await admin();
  await call("POST", "/books", madonna);
  await call("POST", "/books", { title: "Çalıkuşu", authors: ["Reşat Nuri Güntekin"] });
  const titles = async (qs: string) =>
    (await call("GET", `/books?${qs}`)).body.items.map((b: { title: string }) => b.title);

  expect(await titles("q=KURK+ali")).toEqual(["Kürk Mantolu Madonna"]);
  expect(await titles("q=calikusu")).toEqual(["Çalıkuşu"]);
  expect(await titles("q=978-9753638029")).toEqual(["Kürk Mantolu Madonna"]);
  expect(await titles("genre=Roman&room=Salon")).toEqual(["Kürk Mantolu Madonna"]);
  expect(await titles("noGenre=1")).toEqual(["Çalıkuşu"]);
  await call("POST", "/books", { title: "Nutuk", publisher: "Yapı & Kredi", room: "Salon", shelf: "2" });
  expect(await titles(`${new URLSearchParams({ publisher: "Yapı & Kredi" })}`)).toEqual(["Nutuk"]);
  await call("POST", "/books", { title: "Dune", authors: ["Frank Herbert", "Başka Yazar"], translator: "Dost Körpe", seriesName: "Dune", shelf: "1" });
  for (const [key, value] of [["author", "Başka Yazar"], ["translator", "Dost Körpe"], ["series", "Dune"]] as const) {
    expect(await titles(`${new URLSearchParams({ [key]: value })}`)).toEqual(["Dune"]);
  }
  await call("DELETE", `/books/${(await call("GET", "/books?series=Dune")).body.items[0].id}`);
  expect(await titles("noShelf=1&sort=title")).toEqual(["Çalıkuşu", "Kürk Mantolu Madonna"]);
  expect(await titles("noShelf=1&q=nutuk")).toEqual([]);
  expect(await titles("sort=title")).toEqual(["Çalıkuşu", "Kürk Mantolu Madonna", "Nutuk"]);
  expect(await titles("sort=author")).toEqual(["Kürk Mantolu Madonna", "Çalıkuşu", "Nutuk"]);
  expect((await call("GET", "/books?limit=1")).body.total).toBe(3);
});

test("editing replaces authors in order and drops unused names", async () => {
  const call = await admin();
  const { id } = (await call("POST", "/books", madonna)).body;
  const res = await call("PUT", `/books/${id}`, { ...madonna, authors: ["Z Yazar", "A Yazar"], genres: [] });
  expect(res.body.authors).toEqual(["Z Yazar", "A Yazar"]);
  const facets = (await call("GET", "/books/facets")).body;
  expect(facets.authors).toEqual(["A Yazar", "Z Yazar"]);
  expect(facets.genres).toEqual([]);
});

test("bulk update adds genres and fills only the given location fields", async () => {
  const call = await admin();
  const a = (await call("POST", "/books", { ...madonna, shelf: "1" })).body.id;
  const b = (await call("POST", "/books", { title: "Çalıkuşu" })).body.id;
  const c = (await call("POST", "/books", { title: "Nutuk" })).body.id;
  const res = await call("POST", "/books/bulk", { ids: [a, b, 999], genres: ["Klasik"], room: "Çalışma odası" });
  expect(res.body).toEqual({ updated: 2 });
  expect((await call("GET", `/books/${a}`)).body).toMatchObject({
    authors: ["Sabahattin Ali"],
    genres: ["Klasik", "Roman"],
    room: "Çalışma odası",
    shelf: "1",
  });
  // The search text follows the new genre.
  expect((await call("GET", "/books?q=klasik")).body.total).toBe(2);
  expect((await call("GET", `/books/${c}`)).body).toMatchObject({ genres: [], room: null });
  expect((await call("POST", "/books/bulk", { ids: [a], room: " " })).status).toBe(400);
});

test("bulk update can clear the old location", async () => {
  const call = await admin();
  const old = { ...madonna, bookcase: "A", shelf: "1" };
  const a = (await call("POST", "/books", old)).body.id;
  const b = (await call("POST", "/books", old)).body.id;
  const c = (await call("POST", "/books", old)).body.id;
  expect((await call("POST", "/books/bulk", { ids: [a], clearPlace: true })).body).toEqual({ updated: 1 });
  expect((await call("POST", "/books/bulk", { ids: [b], clearPlace: true, room: "Ofis" })).status).toBe(200);
  const get = async (id: number) => (await call("GET", `/books/${id}`)).body;
  expect(await get(a)).toMatchObject({ genres: ["Roman"], room: null, bookcase: null, shelf: null });
  expect(await get(b)).toMatchObject({ room: "Ofis", bookcase: null, shelf: null });
  expect(await get(c)).toMatchObject({ room: "Salon", bookcase: "A", shelf: "1" });
  expect((await call("GET", "/books?noShelf=1")).body.total).toBe(2);
});

test("reading state is private to each user", async () => {
  const ayse = await admin();
  const can = await member(ayse);
  const { id } = (await ayse("POST", "/books", madonna)).body;
  await ayse("PUT", `/books/${id}/reading`, { status: "read", rating: 5, notes: "Harika" });
  expect((await can("GET", `/books/${id}`)).body.reading).toMatchObject({ status: "unread", notes: null });
  expect((await ayse("GET", "/books?status=read")).body.total).toBe(1);
  expect((await can("GET", "/books?status=read")).body.total).toBe(0);
  expect((await can("GET", "/books?status=unread")).body.total).toBe(1);
});

test("stats count the user's own reading states and books finished in the year", async () => {
  const ayse = await admin();
  const can = await member(ayse);
  const empty = { total: 0, finishedInYear: 0, unread: 0, reading: 0, read: 0, abandoned: 0 };
  expect((await ayse("GET", "/books/stats?year=2026")).body).toEqual(empty);

  const readings = [
    { status: "read", finishedAt: "2026-01-01" },
    { status: "read", finishedAt: "2025-12-31" },
    { status: "read" },
    { status: "reading" },
    { status: "abandoned", finishedAt: "2026-03-01" },
    null,
  ];
  for (const reading of readings) {
    const { id } = (await ayse("POST", "/books", madonna)).body;
    if (reading) await ayse("PUT", `/books/${id}/reading`, reading);
  }
  expect((await ayse("GET", "/books/stats?year=2026")).body).toEqual({
    total: 6, finishedInYear: 1, unread: 1, reading: 1, read: 3, abandoned: 1,
  });
  expect((await can("GET", "/books/stats?year=2026")).body).toEqual({ ...empty, total: 6, unread: 6 });
  expect((await ayse("GET", "/books/stats?year=x")).status).toBe(400);
});

test("genre stats count a book in each of its genres", async () => {
  const call = await admin();
  const stats = async () => (await call("GET", "/books/genre-stats")).body;
  expect(await stats()).toEqual({ total: 0, withoutGenre: 0, genres: [] });
  await call("POST", "/books", { title: "A", genres: ["Roman", "Şiir"] });
  await call("POST", "/books", { title: "B", genres: ["Roman", "Çocuk"] });
  await call("POST", "/books", { title: "C" });
  expect(await stats()).toEqual({
    total: 3,
    withoutGenre: 1,
    genres: [
      { name: "Roman", count: 2 },
      { name: "Çocuk", count: 1 },
      { name: "Şiir", count: 1 },
    ],
  });
});

test("books list and sort by the user's own rating", async () => {
  const ayse = await admin();
  const can = await member(ayse);
  const add = async (title: string) => (await ayse("POST", "/books", { title })).body.id;
  const [a, b] = [await add("A"), await add("B")];
  await add("C");
  await ayse("PUT", `/books/${a}/reading`, { status: "read", rating: 2 });
  await ayse("PUT", `/books/${b}/reading`, { status: "read", rating: 5 });
  await can("PUT", `/books/${a}/reading`, { status: "read", rating: 4 });
  const ratings = async (call: typeof ayse) =>
    (await call("GET", "/books?sort=rating")).body.items.map((i: { title: string; rating: number | null }) => [i.title, i.rating]);

  expect(await ratings(ayse)).toEqual([["B", 5], ["A", 2], ["C", null]]);
  expect(await ratings(can)).toEqual([["A", 4], ["B", null], ["C", null]]);
});

test("a book has one open loan and keeps its history", async () => {
  const call = await admin();
  const { id } = (await call("POST", "/books", madonna)).body;
  await call("POST", `/books/${id}/loans`, { borrower: "Mehmet", lentAt: "2026-01-10" });
  expect((await call("POST", `/books/${id}/loans`, { borrower: "Elif", lentAt: "2026-01-11" })).status).toBe(409);
  expect((await call("GET", "/books?lent=1")).body.items[0].lentTo).toBe("Mehmet");
  expect((await call("POST", `/books/${id}/return`, { returnedAt: "2026-01-01" })).status).toBe(400);
  await call("POST", `/books/${id}/return`, { returnedAt: "2026-02-01" });
  await call("POST", `/books/${id}/loans`, { borrower: "Elif", lentAt: "2026-02-02" });
  expect((await call("GET", `/books/${id}`)).body.loans).toHaveLength(2);
  expect((await call("DELETE", `/books/${id}`)).status).toBe(204);
  expect((await call("GET", `/books/${id}`)).status).toBe(404);
});

test("lookup reports copies already owned", async () => {
  const call = await admin();
  await call("POST", "/books", madonna);
  expect((await call("GET", "/lookup/9789753638029")).body).toMatchObject({
    existing: [{ title: "Kürk Mantolu Madonna" }],
    found: { title: "1984" },
  });
  expect((await call("GET", "/lookup/123")).status).toBe(400);
});
