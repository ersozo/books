import { type BookDetail, type BookInput, type LookupResult, normalizeIsbn } from "@books/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { api, bookQuery, facetsQuery, lookup, refreshBooks } from "../api.ts";
import { bookFromHash, bookmarkletUrl } from "../bookmarklet.ts";
import { Icon } from "../components/Icon.tsx";
import { TagInput } from "../components/TagInput.tsx";

const Scanner = lazy(() => import("../components/Scanner.tsx").then((m) => ({ default: m.Scanner })));

const EMPTY: BookInput = {
  title: "",
  originalTitle: null,
  authors: [],
  translator: null,
  publisher: null,
  genres: [],
  isbn: null,
  language: null,
  publishedYear: null,
  edition: null,
  pageCount: null,
  coverUrl: null,
  seriesName: null,
  seriesVolume: null,
  room: null,
  bookcase: null,
  shelf: null,
};

type TextKey = { [K in keyof BookInput]: BookInput[K] extends string | null ? K : never }[keyof BookInput];
type NumberKey = { [K in keyof BookInput]: BookInput[K] extends number | null ? K : never }[keyof BookInput];

const isEmpty = (value: unknown) => value === null || value === "" || (Array.isArray(value) && !value.length);

export function NewBookPage() {
  const navigate = useNavigate();
  // A new key remounts the form; the location carries over for shelf-by-shelf entry.
  const { hash } = useLocation();
  const [round, setRound] = useState(() => ({ key: 0, initial: { ...EMPTY, ...bookFromHash(hash) }, saved: "" }));
  const imported = round.key === 0 && round.initial.title;
  return (
    <>
      <h1>Kitap ekle</h1>
      {round.saved && <p role="status">“{round.saved}” eklendi.</p>}
      {imported && <p role="status">Bilgiler mağaza sayfasından alındı. Kaydetmeden önce kontrol et.</p>}
      <BookForm
        key={round.key}
        initial={round.initial}
        save={(input) => api<BookDetail>("POST", "/books", input)}
        onSaved={(book, another) => {
          if (!another) return navigate(`/books/${book.id}`, { replace: true });
          const { room, bookcase, shelf } = book;
          setRound({ key: round.key + 1, initial: { ...EMPTY, room, bookcase, shelf }, saved: book.title });
          window.scrollTo(0, 0);
        }}
        allowAnother
      />
      <StoreHelp />
    </>
  );
}

function StoreHelp() {
  return (
    <details className="store-help">
      <summary>Amazon, Kitapyurdu veya idefix’ten nasıl eklerim?</summary>
      <p>
        Aşağıdaki düğmeyi tarayıcının yer imleri çubuğuna bir kez sürükle. Sonra bu sitelerden birinde kitabın
        sayfasındayken yer imine tıkla; bu form dolu açılır.
      </p>
      {/* React blocks javascript: links, so the address is set on the element itself. */}
      <a
        className="button"
        ref={(a) => a?.setAttribute("href", bookmarkletUrl(location.origin))}
        onClick={(e) => e.preventDefault()}
      >
        Kitaplığa ekle
      </a>
    </details>
  );
}

export function EditBookPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const book = useQuery(bookQuery(id));
  if (book.error) return <p role="alert">{book.error.message}</p>;
  if (!book.data) return null;
  const { id: _id, reading: _reading, loans: _loans, ...initial } = book.data;
  return (
    <>
      <h1>Kitabı düzenle</h1>
      <BookForm
        key={id}
        initial={initial}
        save={(input) => api<BookDetail>("PUT", `/books/${id}`, input)}
        onSaved={() => navigate(-1)}
      />
    </>
  );
}

type FormProps = {
  initial: BookInput;
  save: (input: BookInput) => Promise<BookDetail>;
  onSaved: (book: BookDetail, another: boolean) => void;
  allowAnother?: boolean;
};

function BookForm({ initial, save, onSaved, allowAnother }: FormProps) {
  const [book, setBook] = useState(initial);
  const [scanning, setScanning] = useState(false);
  const another = useRef(false);
  const facets = useQuery(facetsQuery).data;

  const set = <K extends keyof BookInput>(key: K, value: BookInput[K]) => setBook((b) => ({ ...b, [key]: value }));

  const search = useMutation({
    mutationFn: lookup,
    // Fills only the blanks: whatever was typed by hand wins.
    onSuccess: ({ found }) => {
      if (!found) return;
      setBook((b) => {
        const blanks = Object.entries(found).filter(([key]) => isEmpty(b[key as keyof BookInput]));
        return { ...b, ...Object.fromEntries(blanks) };
      });
    },
  });
  // A book from the bookmarklet arrives with its ISBN: warn about copies and fill the gaps.
  const { mutate: searchFor } = search;
  useEffect(() => {
    if (allowAnother && initial.isbn) searchFor(initial.isbn);
  }, [allowAnother, initial.isbn, searchFor]);
  const submit = useMutation({
    mutationFn: () => save(book),
    onSuccess: (saved) => {
      refreshBooks();
      onSaved(saved, another.current);
    },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate();
  };

  const text = (key: TextKey, label: string, suggestions?: string[], props: { type?: string; required?: boolean } = {}) => (
    <Field id={key} label={label}>
      <input
        id={key}
        value={book[key] ?? ""}
        list={suggestions && `${key}-list`}
        onChange={(e) => set(key, e.target.value)}
        {...props}
      />
      {suggestions && (
        <datalist id={`${key}-list`}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </Field>
  );
  const number = (key: NumberKey, label: string, min = 1) => (
    <Field id={key} label={label}>
      <input
        id={key}
        type="number"
        inputMode="numeric"
        min={min}
        value={book[key] ?? ""}
        onChange={(e) => set(key, e.target.value === "" ? null : e.target.valueAsNumber)}
      />
    </Field>
  );

  return (
    <form onSubmit={onSubmit} className="book-form">
      <section className="isbn-row">
        <Field id="isbn" label="ISBN">
          <input id="isbn" inputMode="text" value={book.isbn ?? ""} onChange={(e) => set("isbn", e.target.value)} />
        </Field>
        <button type="button" onClick={() => setScanning(true)}>
          <Icon name="barcode" />
          Barkod okut
        </button>
        <button
          type="button"
          disabled={!normalizeIsbn(book.isbn ?? "") || search.isPending}
          onClick={() => search.mutate(book.isbn!)}
        >
          {search.isPending ? "Aranıyor…" : "Bilgileri getir"}
        </button>
        <LookupMessage result={search.data} error={search.error} isNew={Boolean(allowAnother)} />
      </section>

      <section>
        <h2>Eser</h2>
        <div className="fields">
          {text("title", "Eser adı", undefined, { required: true })}
          <Field id="authors" label="Yazar">
            <TagInput
              id="authors"
              values={book.authors}
              onChange={(v) => set("authors", v)}
              suggestions={facets?.authors ?? []}
              placeholder="Birden fazlaysa Enter ile ayır"
            />
          </Field>
          <Field id="genres" label="Tür">
            <TagInput
              id="genres"
              values={book.genres}
              onChange={(v) => set("genres", v)}
              suggestions={facets?.genres ?? []}
              placeholder="Roman, tarih…"
            />
          </Field>
          {text("publisher", "Yayınevi", facets?.publishers)}
          {text("translator", "Çevirmen", facets?.translators)}
          {text("originalTitle", "Orijinal adı")}
          {text("language", "Dil", facets?.languages)}
        </div>
      </section>

      <section>
        <h2>Baskı</h2>
        <div className="fields narrow">
          {number("publishedYear", "Basım yılı", 1000)}
          {number("edition", "Baskı no")}
          {number("pageCount", "Sayfa sayısı")}
          {text("seriesName", "Seri", facets?.series)}
          {number("seriesVolume", "Cilt no", 0)}
          {text("coverUrl", "Kapak görseli adresi", undefined, { type: "url" })}
        </div>
      </section>

      <section>
        <h2>Evdeki yeri</h2>
        <div className="fields narrow">
          {text("room", "Oda", facets?.rooms)}
          {text("bookcase", "Dolap", facets?.bookcases)}
          {text("shelf", "Raf", facets?.shelves)}
        </div>
      </section>

      {submit.error && <p role="alert">{submit.error.message}</p>}
      <div className="actions save-bar">
        <button className="primary" disabled={submit.isPending} onClick={() => (another.current = false)}>
          Kaydet
        </button>
        {allowAnother && (
          <button disabled={submit.isPending} onClick={() => (another.current = true)}>
            Kaydet ve yenisini ekle
          </button>
        )}
      </div>

      {scanning && (
        <Suspense>
          <Scanner
            onClose={() => setScanning(false)}
            onScan={(isbn) => {
              setScanning(false);
              set("isbn", isbn);
              search.mutate(isbn);
            }}
          />
        </Suspense>
      )}
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

function LookupMessage({ result, error, isNew }: { result?: LookupResult; error: Error | null; isNew: boolean }) {
  if (error) return <p role="alert">{error.message}</p>;
  if (!result) return null;
  return (
    <div role="status">
      {isNew && result.existing[0] && (
        <p className="warning">
          Bu kitap kitaplığında zaten var: <Link to={`/books/${result.existing[0].id}`}>{result.existing[0].title}</Link>
        </p>
      )}
      <p>
        {result.found
          ? "Bulunan bilgiler boş alanlara yazıldı. Kaydetmeden önce kontrol et."
          : result.unavailable
            ? "Kitap servisine ulaşılamadı. Biraz sonra tekrar dene veya bilgileri elle yaz."
            : "Bu ISBN için kayıt bulunamadı. Bilgileri elle yazabilirsin."}
      </p>
    </div>
  );
}
