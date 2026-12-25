import { type BookDetail, type Reading, type ReadingStatus, readingStatuses } from "@books/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, bookQuery, queryClient, refreshBooks } from "../api.ts";
import { Cover } from "../components/Cover.tsx";
import { formatDate, statusLabels, today } from "../format.ts";

/** Stores the book returned by a mutation and refreshes the lists. */
function onBookChanged(book: BookDetail) {
  queryClient.setQueryData(bookQuery(book.id).queryKey, book);
  refreshBooks();
}

export function BookPage() {
  const id = Number(useParams().id);
  const { data: book, error } = useQuery(bookQuery(id));
  if (error) return <p role="alert">{error.message}</p>;
  if (!book) return null;

  const series = book.seriesName && [book.seriesName, book.seriesVolume].filter((v) => v !== null).join(", cilt ");
  const facts: [string, string | number | null][] = [
    ["Yeri", [book.room, book.bookcase, book.shelf].filter(Boolean).join(" / ")],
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
        <Cover id={book.id} title={book.title} url={book.coverUrl} />
      </aside>
      <div>
        <h1>{book.title}</h1>
        <p className="byline">{book.authors.join(", ")}</p>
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
        <div className="fields narrow">
          <label>
            Durum
            <select value={reading.status} onChange={(e) => setStatus(e.target.value as ReadingStatus)}>
              {readingStatuses.map((s) => (
                <option key={s} value={s}>
                  {statusLabels[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Puan
            <select
              value={reading.rating ?? ""}
              onChange={(e) => update({ rating: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Puan yok</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {"★".repeat(n)}
                </option>
              ))}
            </select>
          </label>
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
