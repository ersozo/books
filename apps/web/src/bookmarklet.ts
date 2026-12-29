import { parseAmazonPage } from "@books/shared";

const PREFIX = "#amazon=";

/**
 * Runs on the Amazon page, so it stays a plain string that no build step touches. It only
 * collects text; parseAmazonPage() interprets it, so most fixes need no reinstalled bookmark.
 */
const collect = `
const text = (el) => (el ? el.textContent : "").replace(/\\s+/g, " ").trim();
const all = (selector) => [...document.querySelectorAll(selector)];
const title = text(document.querySelector("#productTitle, #ebooksProductTitle"));
if (!title) return alert("Bu sayfada kitap bulunamadı. Önce Amazon'da kitabın kendi sayfasını aç.");
const people = all("#bylineInfo .author").map((el) => {
  const role = text(el.querySelector(".contribution"));
  // Names are usually links, but not always; the rest of the element may hold a hidden popover.
  const link = [...el.querySelectorAll("a")].map(text).find(Boolean);
  const copy = el.cloneNode(true);
  copy.querySelectorAll(".contribution, .a-popover-preload, script, style").forEach((child) => child.remove());
  return (link || text(copy)) + " " + role;
});
const details = [
  ...all("#detailBullets_feature_div li, #productDetailsTable li").map(text),
  ...all("#prodDetails tr").map((row) => text(row.querySelector("th")) + ":" + text(row.querySelector("td"))),
  ...all(".rpi-attribute-content").map(
    (el) => text(el.querySelector(".rpi-attribute-label")) + ":" + text(el.querySelector(".rpi-attribute-value")),
  ),
].filter((line) => line.length < 300);
const img = document.querySelector("#landingImage, #imgBlkFront, #ebooksImgBlkFront");
const image = img ? img.dataset.oldHires || img.src : null;
const data = { title, people: people.slice(0, 50), details: details.slice(0, 100), image: image && image.length < 2000 ? image : null };
`;

export const bookmarkletUrl = (origin: string) =>
  `javascript:${encodeURIComponent(
    `(() => {${collect}window.open(${JSON.stringify(`${origin}/books/new${PREFIX}`)} + encodeURIComponent(JSON.stringify(data)));})()`,
  )}`;

/** Reads the book from the URL fragment, which the browser never sends to the server. */
export function bookFromHash(hash: string) {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    return parseAmazonPage(decodeURIComponent(hash.slice(PREFIX.length)));
  } catch {
    return null;
  }
}
