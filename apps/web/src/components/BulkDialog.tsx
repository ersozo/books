import type { BulkUpdate } from "@books/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, facetsQuery, refreshBooks } from "../api.ts";
import { TagInput } from "./TagInput.tsx";

type Props = { ids: number[]; onClose: () => void; onDone: (updated: number) => void };

/** Adds genres to, or sets or clears the location of, all the given books. */
export function BulkDialog({ ids, onClose, onDone }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const facets = useQuery(facetsQuery).data;
  const [genres, setGenres] = useState<string[]>([]);
  const [place, setPlace] = useState({ room: "", bookcase: "", shelf: "" });
  const [clearPlace, setClearPlace] = useState(false);
  useEffect(() => dialog.current?.showModal(), []);

  const save = useMutation({
    mutationFn: (body: BulkUpdate) => api<{ updated: number }>("POST", "/books/bulk", body),
    onSuccess: ({ updated }) => {
      refreshBooks();
      onDone(updated);
    },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ ids, genres, ...place, clearPlace });
  };

  const field = (key: keyof typeof place, label: string, suggestions: string[] = []) => (
    <label>
      {label}
      <input value={place[key]} list={`bulk-${key}`} onChange={(e) => setPlace((p) => ({ ...p, [key]: e.target.value }))} />
      <datalist id={`bulk-${key}`}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </label>
  );

  return (
    <dialog ref={dialog} className="bulk" onClose={onClose} aria-labelledby="bulk-title">
      <form onSubmit={onSubmit} className="stack">
        <h2 id="bulk-title">{ids.length} kitabın türünü veya yerini değiştir</h2>
        <div className="field">
          <label htmlFor="bulk-genres">Eklenecek tür</label>
          <TagInput
            id="bulk-genres"
            values={genres}
            onChange={setGenres}
            suggestions={facets?.genres ?? []}
            placeholder="Roman, tarih…"
          />
        </div>
        <div className="fields narrow">
          {field("room", "Oda", facets?.rooms)}
          {field("bookcase", "Dolap", facets?.bookcases)}
          {field("shelf", "Raf", facets?.shelves)}
        </div>
        <label className="check">
          <input type="checkbox" checked={clearPlace} onChange={(e) => setClearPlace(e.target.checked)} />
          Yer bilgisini temizle
        </label>
        <p className="muted">
          Kitapların mevcut türleri kalır, yeni tür eklenir.{" "}
          {clearPlace
            ? "Eski oda, dolap ve raf silinir; yukarıya yazdıkların yeni yer olur."
            : "Boş bıraktığın alanlar değişmez."}
        </p>
        {save.error && <p role="alert">{save.error.message}</p>}
        <div className="actions">
          <button className="primary" disabled={save.isPending}>
            {ids.length} kitaba uygula
          </button>
          <button type="button" onClick={onClose}>
            Vazgeç
          </button>
        </div>
      </form>
    </dialog>
  );
}
