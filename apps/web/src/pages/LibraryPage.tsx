import { readingStatuses } from "@books/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { facetsQuery, fetchBooks } from "../api.ts";
import { Cover } from "../components/Cover.tsx";
import { Icon } from "../components/Icon.tsx";
import { statusLabels } from "../format.ts";

// Genre names never contain a line break, so this cannot clash with one.
const NO_GENRE = "\n";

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

  const setGenre = (value: string) =>
    setParams(
      (prev) => {
        prev.delete("genre");
        prev.delete("noGenre");
        if (value === NO_GENRE) prev.set("noGenre", "1");
        else if (value) prev.set("genre", value);
        return prev;
      },
      { replace: true },
    );
  const genre = params.has("noGenre") ? NO_GENRE : (params.get("genre") ?? "");

  const clearFilters = () => {
    setSearch("");
    const sort = params.get("sort");
    setParams(sort ? { sort } : {}, { replace: true });
  };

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
  const filtered = ["q", "status", "genre", "noGenre", "room", "lent"].some((key) => params.has(key));

  return (
    <>
      <search className="filters">
        <div className="search-box">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Kitaplarda ara"
            placeholder="Eser, yazar, yayınevi veya ISBN ara"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="chips" role="group" aria-label="Okuma durumu">
          <Chip on={!params.get("status")} onClick={() => setParam("status", "")}>
            Tümü
          </Chip>
          {readingStatuses.map((s) => (
            <Chip key={s} on={params.get("status") === s} onClick={() => setParam("status", s)}>
              {statusLabels[s]}
            </Chip>
          ))}
        </div>
        <div className="chips">
          <select
            aria-label="Tür"
            className={genre ? "on" : undefined}
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
          >
            <option value="">Tüm türler</option>
            <option value={NO_GENRE}>Türü yok</option>
            {facets?.genres.map((g) => <option key={g}>{g}</option>)}
          </select>
          <select
            aria-label="Oda"
            className={params.get("room") ? "on" : undefined}
            value={params.get("room") ?? ""}
            onChange={(e) => setParam("room", e.target.value)}
          >
            <option value="">Tüm odalar</option>
            {facets?.rooms.map((r) => <option key={r}>{r}</option>)}
          </select>
          <Chip on={params.has("lent")} onClick={() => setParam("lent", params.has("lent") ? "" : "1")}>
            Ödünçte
          </Chip>
        </div>
      </search>

      {books.error && <p role="alert">{books.error.message}</p>}
      <div className="list-head">
        <p className="muted" aria-live="polite">
          {books.data && `${total} kitap`}
        </p>
        {filtered && (
          <button className="quiet" onClick={clearFilters}>
            Filtreleri temizle
          </button>
        )}
        <select aria-label="Sıralama" value={params.get("sort") ?? ""} onChange={(e) => setParam("sort", e.target.value)}>
          <option value="">Son eklenen</option>
          <option value="title">Eser adı</option>
          <option value="author">Yazar soyadı</option>
          <option value="rating">Puanım</option>
        </select>
      </div>
      {books.isPending && (
        <div className="grid" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="cover skeleton" />
          ))}
        </div>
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
              <Icon name="plus" />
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
                <Cover id={book.id} title={book.title} authors={book.authors} url={book.coverUrl} />
                {book.lentTo && <span className="stamp">Ödünç: {book.lentTo}</span>}
              </div>
              <strong>{book.title}</strong>
              <span className="muted">{book.authors.join(", ")}</span>
              {(book.status !== "unread" || book.rating !== null) && (
                <span className="mine">
                  {book.status !== "unread" && <span className={`status ${book.status}`}>{statusLabels[book.status]}</span>}
                  {book.rating !== null && (
                    <span className="rating">
                      <span aria-hidden="true">★ {book.rating}</span>
                      <span className="visually-hidden">Puanın: {book.rating}</span>
                    </span>
                  )}
                </span>
              )}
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

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={on ? "chip on" : "chip"} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}
