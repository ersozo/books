import { type BookDetail, type Reading, type ReadingStatus, readingStatuses } from "@books/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, bookQuery, queryClient, refreshBooks } from "../api.ts";
import { Cover } from "../components/Cover.tsx";
import { Icon } from "../components/Icon.tsx";
import { formatDate, statusLabels, today } from "../format.ts";

/** Stores the book returned by a mutation and refreshes the lists. */
function onBookChanged(book: BookDetail) {
  queryClient.setQueryData(bookQuery(book.id).queryKey, book);
  refreshBooks();
}

export function BookPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data: book, error } = useQuery(bookQuery(id));
  if (error) return <p role="alert">{error.message}</p>;
  if (!book) return null;

  const series = book.seriesName && [book.seriesName, book.seriesVolume].filter((v) => v !== null).join(", cilt ");
  const place = [book.room, book.bookcase, book.shelf].filter(Boolean).join(" / ");
  const facts: [string, string | number | null][] = [
    ["Tür", book.genres.join(", ")],
    ["Yayınevi", book.publisher],
    ["Çevirmen", book.translator],
    ["Orijinal adı", book.originalTitle],
    ["Dil", book.language],
    ["Seri", series],
    ["Basım yılı", book.publishedYear],
    ["Baskı", book.edition],
    ["Sayfa", book.pageCount],
    ["ISBN", book.isbn],
  ];

  return (
    <article className="book">
      <aside>
        {/* Going back keeps the list's filters; a page opened directly has no history to return to. */}
        <button className="quiet" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/"))}>
          <Icon name="back" />
          Geri
        </button>
        <Cover id={book.id} title={book.title} authors={book.authors} url={book.coverUrl} />
      </aside>
      <div>
        <h1>{book.title}</h1>
        <p className="byline">{book.authors.join(", ")}</p>
        {place && (
          <p className="place">
            <Icon name="pin" />
            <span className="visually-hidden">Yeri: </span>
            {place}
          </p>
        )}
        <dl>
          {facts
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
        <div className="actions">
          <Link to={`/books/${book.id}/edit`} className="button">
            Düzenle
          </Link>
          <DeleteButton id={book.id} />
        </div>
        <ReadingForm key={`reading-${book.id}`} book={book} />
        <Loans key={`loans-${book.id}`} book={book} />
      </div>
    </article>
  );
}

function DeleteButton({ id }: { id: number }) {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => api("DELETE", `/books/${id}`),
    onSuccess: () => {
      navigate("/", { replace: true });
      queryClient.removeQueries({ queryKey: bookQuery(id).queryKey });
      refreshBooks();
    },
  });
  if (!confirming) return <button onClick={() => setConfirming(true)}>Sil</button>;
  return (
    <>
      <button className="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
        Kalıcı olarak sil
      </button>
      <button onClick={() => setConfirming(false)}>Vazgeç</button>
      {remove.error && <p role="alert">{remove.error.message}</p>}
    </>
  );
}

function ReadingForm({ book }: { book: BookDetail }) {
  const [reading, setReading] = useState<Reading>(book.reading);
  const save = useMutation({
    mutationFn: () => api<BookDetail>("PUT", `/books/${book.id}/reading`, reading),
    onSuccess: onBookChanged,
  });
  const update = (patch: Partial<Reading>) => {
    save.reset();
    setReading((r) => ({ ...r, ...patch }));
  };
  const setStatus = (status: ReadingStatus) => {
    const patch: Partial<Reading> = { status };
    // Dates are guessed only for changes happening now, not for books read years ago.
    if (status === "reading") patch.startedAt = reading.startedAt ?? today();
    if (status === "read" && reading.status === "reading") patch.finishedAt = reading.finishedAt ?? today();
    update(patch);
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <section>
      <h2>Okuma kaydın</h2>
      <form onSubmit={onSubmit}>
        <fieldset>
          <legend>Durum</legend>
          <div className="segmented">
            {readingStatuses.map((s) => (
              <label key={s}>
                <input type="radio" name="status" checked={reading.status === s} onChange={() => setStatus(s)} />
                {statusLabels[s]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Puan</legend>
          <div className="stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={n <= (reading.rating ?? 0) ? "on" : undefined}>
                <input
                  type="radio"
                  name="rating"
                  aria-label={`${n} yıldız`}
                  checked={reading.rating === n}
                  onChange={() => update({ rating: n })}
                />
                ★
              </label>
            ))}
            {reading.rating !== null && (
              <button type="button" className="quiet" onClick={() => update({ rating: null })}>
                Puanı kaldır
              </button>
            )}
          </div>
        </fieldset>
        <div className="fields narrow">
          <label>
            Başlama
            <input type="date" value={reading.startedAt ?? ""} onChange={(e) => update({ startedAt: e.target.value || null })} />
          </label>
          <label>
            Bitiş
            <input type="date" value={reading.finishedAt ?? ""} onChange={(e) => update({ finishedAt: e.target.value || null })} />
          </label>
        </div>
        <label>
          Notlar
          <textarea rows={4} value={reading.notes ?? ""} onChange={(e) => update({ notes: e.target.value })} />
        </label>
        {save.error && <p role="alert">{save.error.message}</p>}
        <div className="actions">
          <button className="primary" disabled={save.isPending}>
            Kaydet
          </button>
          {save.isSuccess && <span role="status">Kaydedildi</span>}
          <span className="muted">Bu kaydı yalnızca sen görürsün.</span>
        </div>
      </form>
    </section>
  );
}

function Loans({ book }: { book: BookDetail }) {
  const [borrower, setBorrower] = useState("");
  const [date, setDate] = useState(today());
  const open = book.loans.find((l) => !l.returnedAt);
  const past = book.loans.filter((l) => l.returnedAt);

  const submit = useMutation({
    mutationFn: () =>
      open
        ? api<BookDetail>("POST", `/books/${book.id}/return`, { returnedAt: date })
        : api<BookDetail>("POST", `/books/${book.id}/loans`, { borrower, lentAt: date }),
    onSuccess: (updated) => {
      setBorrower("");
      setDate(today());
      onBookChanged(updated);
    },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate();
  };

  return (
    <section>
      <h2>Ödünç</h2>
      {open && (
        <p>
          <strong>{open.borrower}</strong> {formatDate(open.lentAt)} tarihinde aldı.
        </p>
      )}
      <form onSubmit={onSubmit} className="inline-form">
        {!open && (
          <label>
            Kime
            <input required value={borrower} onChange={(e) => setBorrower(e.target.value)} />
          </label>
        )}
        <label>
          {open ? "İade tarihi" : "Veriliş tarihi"}
          <input type="date" required value={date} min={open?.lentAt} onChange={(e) => setDate(e.target.value)} />
        </label>
        <button disabled={submit.isPending}>{open ? "İade alındı" : "Ödünç ver"}</button>
      </form>
      {submit.error && <p role="alert">{submit.error.message}</p>}
      {past.length > 0 && (
        <ul className="history">
          {past.map((l) => (
            <li key={l.id}>
              {l.borrower}, {formatDate(l.lentAt)} – {formatDate(l.returnedAt!)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
