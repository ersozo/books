import { readingStatuses } from "@books/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { facetsQuery, fetchBooks } from "../api.ts";
import { Cover } from "../components/Cover.tsx";
import { statusLabels } from "../format.ts";

export function LibraryPage() {
  // Search and filters live in the URL, so the back button returns to the same list.
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("q") ?? "");
  const facets = useQuery(facetsQuery).data;

  const setParam = (key: string, value: string) =>
    setParams(
      (prev) => {
        if (value) prev.set(key, value);
        else prev.delete(key);
        return prev;
      },
      { replace: true },
    );

  useEffect(() => {
    if (search === (params.get("q") ?? "")) return;
    const timer = setTimeout(() => setParam("q", search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const books = useInfiniteQuery({
    queryKey: ["books", "list", params.toString()],
    queryFn: ({ pageParam }) => fetchBooks(params, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return last.items.length && loaded < last.total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });
  const items = books.data?.pages.flatMap((p) => p.items) ?? [];
  const total = books.data?.pages[0]?.total ?? 0;
  const filtered = ["q", "status", "genre", "room", "lent"].some((key) => params.has(key));

  return (
    <>
      <search className="filters">
        <input
          type="search"
          aria-label="Kitaplarda ara"
          placeholder="Eser, yazar, yayınevi veya ISBN ara"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="Okuma durumu" value={params.get("status") ?? ""} onChange={(e) => setParam("status", e.target.value)}>
          <option value="">Tüm durumlar</option>
          {readingStatuses.map((s) => (
            <option key={s} value={s}>
              {statusLabels[s]}
            </option>
          ))}
        </select>
        <select aria-label="Tür" value={params.get("genre") ?? ""} onChange={(e) => setParam("genre", e.target.value)}>
          <option value="">Tüm türler</option>
          {facets?.genres.map((g) => <option key={g}>{g}</option>)}
        </select>
        <select aria-label="Oda" value={params.get("room") ?? ""} onChange={(e) => setParam("room", e.target.value)}>
          <option value="">Tüm odalar</option>
          {facets?.rooms.map((r) => <option key={r}>{r}</option>)}
        </select>
        <select aria-label="Sıralama" value={params.get("sort") ?? ""} onChange={(e) => setParam("sort", e.target.value)}>
          <option value="">Son eklenen</option>
          <option value="title">Eser adı</option>
          <option value="author">Yazar soyadı</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={params.has("lent")} onChange={(e) => setParam("lent", e.target.checked ? "1" : "")} />
          Ödünçte
        </label>
      </search>

      {books.error && <p role="alert">{books.error.message}</p>}
      {books.data && (
        <p className="muted" aria-live="polite">
          {total} kitap
        </p>
      )}
      {books.data && !items.length && (
        <div className="empty">
          <h1>{filtered ? "Eşleşen kitap yok" : "Raflar henüz boş"}</h1>
          <p>
            {filtered
              ? "Aramayı kısaltmayı veya bir filtreyi kaldırmayı dene."
              : "Barkodunu okutarak ya da bilgilerini yazarak ilk kitabını ekle."}
          </p>
          {!filtered && (
            <Link to="/books/new" className="button primary">
              Kitap ekle
            </Link>
          )}
        </div>
      )}
      <ul className="grid">
        {items.map((book) => (
          <li key={book.id}>
            <Link to={`/books/${book.id}`}>
              <div className="cover-frame">
                <Cover id={book.id} title={book.title} url={book.coverUrl} />
                {book.lentTo && <span className="stamp">Ödünç: {book.lentTo}</span>}
              </div>
              <strong>{book.title}</strong>
              <span className="muted">{book.authors.join(", ")}</span>
              {book.status !== "unread" && <span className={`status ${book.status}`}>{statusLabels[book.status]}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {books.hasNextPage && (
        <button className="more" disabled={books.isFetchingNextPage} onClick={() => books.fetchNextPage()}>
          Daha fazla göster
        </button>
      )}
    </>
  );
}
