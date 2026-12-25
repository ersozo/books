import type { ReadingStatus } from "@books/shared";

export const statusLabels: Record<ReadingStatus, string> = {
  unread: "Okunmadı",
  reading: "Okunuyor",
  read: "Okundu",
  abandoned: "Yarım kaldı",
};

/** Local date as YYYY-MM-DD. */
export const today = () => new Date().toLocaleDateString("sv");

export const formatDate = (iso: string) =>
  new Date(`${iso}T00:00`).toLocaleDateString("tr", { day: "numeric", month: "long", year: "numeric" });
