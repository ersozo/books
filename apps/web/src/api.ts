import type { AuthStatus, BookDetail, BookPage, BookStats, Facets, GenreStats, LookupResult } from "@books/shared";
import { QueryCache, QueryClient, queryOptions } from "@tanstack/react-query";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Sunucuya ulaşılamıyor. Bağlantını kontrol et", 0);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? "Sunucu hatası", res.status);
  return data;
}

export const queryClient: QueryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400) },
  },
  queryCache: new QueryCache({
    // An expired session sends the app back to the login screen.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) queryClient.invalidateQueries({ queryKey: ["auth"] });
    },
  }),
});

export const authQuery = queryOptions({
  queryKey: ["auth"],
  queryFn: () => api<AuthStatus>("GET", "/auth/status"),
});

// All library data lives under the "books" key, so one invalidation refreshes everything.
export const bookQuery = (id: number) =>
  queryOptions({ queryKey: ["books", "detail", id], queryFn: () => api<BookDetail>("GET", `/books/${id}`) });

export const facetsQuery = queryOptions({
  queryKey: ["books", "facets"],
  queryFn: () => api<Facets>("GET", "/books/facets"),
});

export const genreStatsQuery = queryOptions({
  queryKey: ["books", "genre-stats"],
  queryFn: () => api<GenreStats>("GET", "/books/genre-stats"),
});

export const statsQuery = (year: number) =>
  queryOptions({
    queryKey: ["books", "stats", year],
    queryFn: () => api<BookStats>("GET", `/books/stats?year=${year}`),
  });

export const fetchBooks = (params: URLSearchParams, offset: number) => {
  const query = new URLSearchParams(params);
  query.set("offset", String(offset));
  return api<BookPage>("GET", `/books?${query}`);
};

export const lookup = (isbn: string) => api<LookupResult>("GET", `/lookup/${encodeURIComponent(isbn)}`);

export const refreshBooks = () => queryClient.invalidateQueries({ queryKey: ["books"] });
