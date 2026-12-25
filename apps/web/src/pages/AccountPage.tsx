import type { User } from "@books/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router";
import { Avatar } from "../components/Avatar.tsx";
import { api, authQuery, queryClient } from "../api.ts";

const formValues = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};

export function AccountPage({ user }: { user: User }) {
  const navigate = useNavigate();
  const logout = useMutation({
    mutationFn: () => api("POST", "/auth/logout"),
    onSuccess: async () => {
      navigate("/");
      queryClient.removeQueries({ queryKey: ["books"] });
      queryClient.removeQueries({ queryKey: ["users"] });
      await queryClient.invalidateQueries({ queryKey: authQuery.queryKey });
    },
  });
  return (
    <>
      <header className="profile">
        <Avatar name={user.name} />
        <div>
          <h1>{user.name}</h1>
          <p className="muted">{user.username}</p>
        </div>
        <button onClick={() => logout.mutate()}>Çıkış yap</button>
      </header>
      {logout.error && <p role="alert">{logout.error.message}</p>}
      <PasswordForm />
      {user.role === "admin" && <Members me={user} />}
    </>
  );
}

function PasswordForm() {
  const change = useMutation({ mutationFn: (body: unknown) => api("PUT", "/users/me/password", body) });
  return (
    <section>
      <h2>Parola</h2>
      <form
        className="inline-form"
        onSubmit={(e) => {
          const form = e.currentTarget;
          change.mutate(formValues(e), { onSuccess: () => form.reset() });
        }}
      >
        <label>
          Mevcut parola
          <input name="currentPassword" type="password" required autoComplete="current-password" />
        </label>
        <label>
          Yeni parola
          <input name="password" type="password" required minLength={8} autoComplete="new-password" />
        </label>
        <button disabled={change.isPending}>Parolayı değiştir</button>
      </form>
      {change.error && <p role="alert">{change.error.message}</p>}
      {change.isSuccess && <p role="status">Parola değişti. Diğer cihazlardaki oturumlar kapatıldı.</p>}
    </section>
  );
}

function Members({ me }: { me: User }) {
  const [removing, setRemoving] = useState<number | null>(null);
  const members = useQuery({ queryKey: ["users"], queryFn: () => api<User[]>("GET", "/users") });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["users"] });
  const add = useMutation({ mutationFn: (body: unknown) => api("POST", "/users", body), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: number) => api("DELETE", `/users/${id}`), onSuccess: refresh });

  return (
    <section>
      <h2>Aile üyeleri</h2>
      <p className="muted">Herkes aynı kitaplığı görür ve düzenler. Okuma durumu, puan ve notlar kişiye özeldir.</p>
      <ul className="members">
        {members.data?.map((m) => (
          <li key={m.id}>
            <span className="member">
              <Avatar name={m.name} />
              <span>
                <strong>{m.name}</strong> <span className="muted">{m.username}</span>
              </span>
            </span>
            {m.id !== me.id &&
              (removing === m.id ? (
                <span className="actions">
                  <button className="danger" disabled={remove.isPending} onClick={() => remove.mutate(m.id)}>
                    Hesabı ve okuma kayıtlarını sil
                  </button>
                  <button onClick={() => setRemoving(null)}>Vazgeç</button>
                </span>
              ) : (
                <button onClick={() => setRemoving(m.id)}>Sil</button>
              ))}
          </li>
        ))}
      </ul>
      <form
        className="inline-form"
        onSubmit={(e) => {
          const form = e.currentTarget;
          add.mutate(formValues(e), { onSuccess: () => form.reset() });
        }}
      >
        <label>
          Ad
          <input name="name" required autoComplete="off" />
        </label>
        <label>
          Kullanıcı adı
          <input name="username" required autoComplete="off" autoCapitalize="none" />
        </label>
        <label>
          Parola
          <input name="password" type="password" required minLength={8} autoComplete="new-password" />
        </label>
        <button disabled={add.isPending}>Üye ekle</button>
      </form>
      {(add.error ?? remove.error ?? members.error) && (
        <p role="alert">{(add.error ?? remove.error ?? members.error)?.message}</p>
      )}
    </section>
  );
}
