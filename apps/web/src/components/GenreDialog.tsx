import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { genreStatsQuery } from "../api.ts";
import { Icon } from "./Icon.tsx";

/** `onPick` gets the chosen genre, or null for the books without one. */
type Props = { onClose: () => void; onPick: (genre: string | null) => void };

/** Shows how many books of the whole library, regardless of filters, belong to each genre. */
export function GenreDialog({ onClose, onPick }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { data, error } = useQuery(genreStatsQuery);
  useEffect(() => dialog.current?.showModal(), []);

  const genres = data?.genres ?? [];
  const withoutGenre = data?.withoutGenre ?? 0;
  // The longest bar fills its column.
  const max = Math.max(withoutGenre, ...genres.map((g) => g.count));
  const overlapping = data && genres.reduce((n, g) => n + g.count, withoutGenre) > data.total;

  return (
    <dialog ref={dialog} className="bulk" onClose={onClose} aria-labelledby="genre-title">
      <div className="genre-head">
        <h2 id="genre-title">Türlere göre kitaplar</h2>
        <button type="button" className="quiet" aria-label="Kapat" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {error && <p role="alert">{error.message}</p>}
      {!data && !error && <p className="muted">Yükleniyor…</p>}
      {data?.total === 0 && <p className="muted">Kitaplıkta henüz kitap yok.</p>}
      {data && data.total > 0 && (
        <>
          <table className="genre-stats">
            {/* The header spans two columns, so the widths have to be set here. */}
            <colgroup>
              <col className="name" />
              <col />
              <col className="count" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Tür</th>
                <th scope="col" colSpan={2}>
                  Kitap
                </th>
              </tr>
            </thead>
            <tbody>
              {genres.map((g) => (
                <Row key={g.name} label={g.name} count={g.count} max={max} onPick={() => onPick(g.name)} />
              ))}
              {withoutGenre > 0 && <Row label="Türü yok" count={withoutGenre} max={max} none onPick={() => onPick(null)} />}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Toplam kitap</th>
                <td colSpan={2}>{data.total}</td>
              </tr>
            </tfoot>
          </table>
          {overlapping && (
            <p className="muted">
              Birden çok türü olan kitaplar her türünde sayılır, bu yüzden türlerin toplamı kitap sayısından fazladır.
            </p>
          )}
        </>
      )}
    </dialog>
  );
}

type RowProps = { label: string; count: number; max: number; none?: boolean; onPick: () => void };

function Row({ label, count, max, none, onPick }: RowProps) {
  // The whole row takes the click; the button makes it reachable by keyboard, and its click bubbles up here.
  return (
    <tr onClick={onPick}>
      <th scope="row">
        <button type="button">{label}</button>
      </th>
      <td aria-hidden="true">
        <div className={none ? "bar none" : "bar"} style={{ width: `${(count / max) * 100}%` }} />
      </td>
      <td>{count}</td>
    </tr>
  );
}
