import { useQuery } from "@tanstack/react-query";
import { Link, NavLink, Route, Routes } from "react-router";
import { authQuery } from "./api.ts";
import { AccountPage } from "./pages/AccountPage.tsx";
import { AuthPage } from "./pages/AuthPage.tsx";
import { BookPage } from "./pages/BookPage.tsx";
import { EditBookPage, NewBookPage } from "./pages/BookFormPage.tsx";
import { LibraryPage } from "./pages/LibraryPage.tsx";

export function App() {
  const auth = useQuery(authQuery);
  if (auth.isPending) return null;
  if (!auth.data) {
    return (
      <main className="page">
        <p role="alert">{auth.error?.message}</p>
        <button onClick={() => auth.refetch()}>Tekrar dene</button>
      </main>
    );
  }
  const { user, needsSetup } = auth.data;
  if (!user) return <AuthPage needsSetup={needsSetup} />;

  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">
          Kitaplık
        </Link>
        <nav>
          <NavLink to="/account">{user.name}</NavLink>
          <Link to="/books/new" className="button primary">
            Kitap ekle
          </Link>
        </nav>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<LibraryPage />} />
          <Route path="/books/new" element={<NewBookPage />} />
          <Route path="/books/:id" element={<BookPage />} />
          <Route path="/books/:id/edit" element={<EditBookPage />} />
          <Route path="/account" element={<AccountPage user={user} />} />
          <Route path="*" element={<p>Sayfa bulunamadı.</p>} />
        </Routes>
      </main>
    </>
  );
}
