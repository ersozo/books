import { useMutation } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { Logo } from "../components/Icon.tsx";
import { api, authQuery, queryClient } from "../api.ts";

/** Book spines for the decorative shelf: colour, width and height in percent. */
const SPINES: [string, number, number][] = [
  ["#e9efec", 13, 78],
  ["#9dbdb2", 8, 66],
  ["#e5532d", 11, 88],
  ["#d8b45a", 7, 58],
  ["#e9efec", 9, 71],
  ["#5f9c8b", 14, 82],
  ["#9dbdb2", 7, 62],
  ["#e5532d", 6, 74],
  ["#e9efec", 10, 90],
];

export function AuthPage({ needsSetup }: { needsSetup: boolean }) {
  const submit = useMutation({
    mutationFn: (body: unknown) => api("POST", needsSetup ? "/auth/setup" : "/auth/login", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authQuery.queryKey }),
  });
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submit.mutate(Object.fromEntries(new FormData(e.currentTarget)));
  };

  return (
    <main className="auth">
      <div className="auth-shelf" aria-hidden="true">
        {SPINES.map(([color, width, height], i) => (
          <i key={i} style={{ background: color, width: `${width}%`, height: `${height}%` }} />
        ))}
      </div>
      <div className="auth-panel">
        <Logo />
        <h1>Kitaplık</h1>
        <p>{needsSetup ? "İlk hesabı oluştur. Bu hesap yönetici olur ve aile üyelerini ekleyebilir." : "Evdeki kitaplar için giriş yap."}</p>
        <form onSubmit={onSubmit} className="stack">
          {needsSetup && (
            <label>
              Adın
              <input name="name" required autoComplete="name" />
            </label>
          )}
          <label>
            Kullanıcı adı
            <input name="username" required autoComplete="username" autoCapitalize="none" />
          </label>
          <label>
            Parola
            <input
              name="password"
              type="password"
              required
              minLength={needsSetup ? 8 : undefined}
              autoComplete={needsSetup ? "new-password" : "current-password"}
            />
          </label>
          {submit.error && <p role="alert">{submit.error.message}</p>}
          <button className="primary" disabled={submit.isPending}>
            {needsSetup ? "Hesabı oluştur" : "Giriş yap"}
          </button>
        </form>
      </div>
    </main>
  );
}
