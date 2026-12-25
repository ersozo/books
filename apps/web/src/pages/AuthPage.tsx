import { useMutation } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { api, authQuery, queryClient } from "../api.ts";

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
    </main>
  );
}
