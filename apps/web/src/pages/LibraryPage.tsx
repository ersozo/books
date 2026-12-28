import { type BookSummary, readingStatuses } from "@books/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { facetsQuery, fetchBooks } from "../api.ts";
import { BulkDialog } from "../components/BulkDialog.tsx";
import { Cover } from "../components/Cover.tsx";
import { GenreDialog } from "../components/GenreDialog.tsx";
import { Icon } from "../components/Icon.tsx";
import { statusLabels } from "../format.ts";

// Genre and room names never contain a line break, so this cannot clash with one.
const NONE = "\n";

// Set from a book's page. They have too many values for a select, so they only show while active.
const LINKED_FILTERS = [
  ["author", "Yazar"],
  ["translator", "Çevirmen"],
  ["series", "Seri"],
] as const;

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

  /** For a select whose "none" option has its own URL parameter. */
  const setChoice = (key: string, noneKey: string, value: string) =>
    setParams(
      (prev) => {
        prev.delete(key);
        prev.delete(noneKey);
        if (value === NONE) prev.set(noneKey, "1");
        else if (value) prev.set(key, value);
        return prev;
      },
      { replace: true },
    );
  const genre = params.has("noGenre") ? NONE : (params.get("genre") ?? "");
  const publisher = params.get("publisher") ?? "";
  const room = params.has("noShelf") ? NONE : (params.get("room") ?? "");

  /** Replaces all filters but keeps the sort order. */
  const resetFilters = (filters: Record<string, string> = {}) => {
    setSearch("");
    const sort = params.get("sort");
    setParams(sort ? { ...filters, sort } : filters, { replace: true });
  };

  /** Drops the other filters, so the list has as many books as the genre table says. */
  const showGenre = (name: string | null) => {
    resetFilters(name === null ? { noGenre: "1" } : { genre: name });
    setShowGenres(false);
  };

  // Reads the URL when the timer fires, so filters changed in the meantime are kept.
  const applySearch = useEffectEvent(() => setParam("q", search));
  useEffect(() => {
    if (search === (params.get("q") ?? "")) return;
    const timer = setTimeout(() => applySearch(), 250);
    return () => clearTimeout(timer);
  }, [search]);

  // null means the page is not in selection mode.
  const [selected, setSelected] = useState<ReadonlySet<number> | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [showGenres, setShowGenres] = useState(false);
  const [updated, setUpdated] = useState(0);
  const listKey = params.toString();
  // A new filter hides the chosen books, and hidden books must not be changed by accident.
  useEffect(() => setSelected((s) => s && new Set()), [listKey]);
  const select = (ids: ReadonlySet<number> | null) => {
    setUpdated(0);
    setSelected(ids);
  };
  const toggle = (id: number) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    select(next);
  };

  const books = useInfiniteQuery({
    queryKey: ["books", "list", listKey],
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
  const filtered = ["q", "status", "genre", "noGenre", "author", "publisher", "translator", "series", "room", "noShelf", "lent"].some((key) => params.has(key));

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
          {LINKED_FILTERS.map(([key, label]) => {
            const value = params.get(key);
            return (
              value && (
                <button
                  key={key}
                  type="button"
                  className="chip on linked"
                  aria-label={`${label}: ${value}, filtreyi kaldır`}
                  onClick={() => setParam(key, "")}
                >
                  <span>
                    {label}: {value}
                  </span>
                  <Icon name="close" />
                </button>
              )
            );
          })}
          <button
            type="button"
            className="chip icon-only"
            aria-label="Tür dağılımı"
            title="Tür dağılımı"
            aria-haspopup="dialog"
            onClick={() => setShowGenres(true)}
          >
            <Icon name="bars" />
          </button>
          <select
            aria-label="Tür"
            className={genre ? "on" : undefined}
            value={genre}
            onChange={(e) => setChoice("genre", "noGenre", e.target.value)}
          >
            <option value="">Tüm türler</option>
            <option value={NONE}>Türü yok</option>
            {facets?.genres.map((g) => <option key={g}>{g}</option>)}
          </select>
          <select
            aria-label="Yayınevi"
            className={publisher ? "on" : undefined}
            value={publisher}
            onChange={(e) => setParam("publisher", e.target.value)}
          >
            <option value="">Tüm yayınevleri</option>
            {facets?.publishers.map((p) => <option key={p}>{p}</option>)}
          </select>
          <select
            aria-label="Oda"
            className={room ? "on" : undefined}
            value={room}
            onChange={(e) => setChoice("room", "noShelf", e.target.value)}
          >
            <option value="">Tüm odalar</option>
            <option value={NONE}>Rafı yok</option>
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
          <button className="quiet" onClick={() => resetFilters()}>
            Filtreleri temizle
          </button>
        )}
        {(items.length > 0 || selected) && (
          <button className="quiet select-toggle" onClick={() => select(selected ? null : new Set())}>
            {selected ? "Seçimi bitir" : "Seç"}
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
            {selected ? (
              <label>
                <input type="checkbox" checked={selected.has(book.id)} onChange={() => toggle(book.id)} />
                <BookCard book={book} />
              </label>
            ) : (
              <Link to={`/books/${book.id}`}>
                <BookCard book={book} />
              </Link>
            )}
          </li>
        ))}
      </ul>
      {books.hasNextPage && (
        <button className="more" disabled={books.isFetchingNextPage} onClick={() => books.fetchNextPage()}>
          Daha fazla göster
        </button>
      )}

      {selected && (
        <div className="select-bar">
          <span role="status">
            {updated > 0 ? `${updated} kitap güncellendi` : selected.size ? `${selected.size} kitap seçili` : "Kitaplara dokunarak seç"}
          </span>
          {selected.size > 0 ? (
            <button onClick={() => select(new Set())}>Seçimi temizle</button>
          ) : (
            <button
              disabled={!items.length || books.isPlaceholderData}
              onClick={() => select(new Set(items.map((b) => b.id)))}
            >
              Görünenleri seç ({items.length})
            </button>
          )}
          <button className="primary" disabled={!selected.size} onClick={() => setAssigning(true)}>
            Tür veya yer değiştir
          </button>
        </div>
      )}
      {showGenres && <GenreDialog onClose={() => setShowGenres(false)} onPick={showGenre} />}
      {selected && assigning && (
        <BulkDialog
          ids={[...selected]}
          onClose={() => setAssigning(false)}
          onDone={(count) => {
            setAssigning(false);
            setSelected(new Set());
            setUpdated(count);
          }}
        />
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

function BookCard({ book }: { book: BookSummary }) {
  return (
    <>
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
    </>
  );
}
