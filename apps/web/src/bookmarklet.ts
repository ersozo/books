import { parseStorePage } from "@books/shared";

// Bookmarks added before other stores were supported still send "#amazon=".
const PREFIX = /^#(?:book|amazon)=/;

/**
 * Runs on the store's page, so it stays a plain string that no build step touches. It only
 * collects text; parseStorePage() interprets it, so most fixes need no reinstalled bookmark.
 */
const collect = `
const text = (el) => (el ? el.textContent : "").replace(/\\s+/g, " ").trim();
const all = (selector) => [...document.querySelectorAll(selector)];

const amazon = () => ({
  title: text(document.querySelector("#productTitle, #ebooksProductTitle")),
  people: all("#bylineInfo .author").map((el) => {
    const role = text(el.querySelector(".contribution"));
    // Names are usually links, but not always; the rest of the element may hold a hidden popover.
    const link = [...el.querySelectorAll("a")].map(text).find(Boolean);
    const copy = el.cloneNode(true);
    copy.querySelectorAll(".contribution, .a-popover-preload, script, style").forEach((child) => child.remove());
    return (link || text(copy)) + " " + role;
  }),
  details: [
    ...all("#detailBullets_feature_div li, #productDetailsTable li").map(text),
    ...all("#prodDetails tr").map((row) => text(row.querySelector("th")) + ":" + text(row.querySelector("td"))),
    ...all(".rpi-attribute-content").map(
      (el) => text(el.querySelector(".rpi-attribute-label")) + ":" + text(el.querySelector(".rpi-attribute-value")),
    ),
  ],
  image: all("#landingImage, #imgBlkFront, #ebooksImgBlkFront").map((img) => img.dataset.oldHires || img.src)[0],
});

// Kitapyurdu and idefix describe the book in JSON-LD; the page itself fills in the rest.
const others = () => {
  const book = all('script[type="application/ld+json"]')
    .flatMap((script) => {
      try {
        const json = JSON.parse(script.textContent);
        return json["@graph"] || json;
      } catch {
        return [];
      }
    })
    .find((node) => node && [].concat(node["@type"]).includes("Book"));
  if (!book) return {};
  const name = (node) => (node && node.name) || "";
  const links = (path) => all('.ky-pd-heading__authors a[href*="/' + path + '/"]').map(text);
  const authors = links("yazar");
  const image = [].concat(book.image)[0];
  return {
    title: book.name,
    people: (authors.length ? authors : [].concat(book.author).map(name)).map((author) => author + " (Yazar)"),
    details: [
      "Yayınevi:" + (links("yayinevi")[0] || name(book.publisher)),
      "ISBN:" + (book.isbn || book.gtin13 || ""),
      ...all(".ky-pd-attributes__item").map(text),
      ...all("p").filter((p) => text(p) === "Basım Dili").map((p) => "Dil:" + text(p.nextElementSibling)),
    ],
    image: image && (image.url || image),
  };
};

const page = document.querySelector("#productTitle, #ebooksProductTitle") ? amazon() : others();
if (!page.title) return alert("Bu sayfada kitap bulunamadı. Önce Amazon, Kitapyurdu veya idefix'te kitabın kendi sayfasını aç.");
const data = {
  title: page.title,
  people: page.people.slice(0, 50),
  details: page.details.filter((line) => line.length < 300).slice(0, 100),
  image: typeof page.image === "string" && page.image.length < 2000 ? page.image : null,
};
`;

export const bookmarkletUrl = (origin: string) =>
  `javascript:${encodeURIComponent(
    `(() => {${collect}window.open(${JSON.stringify(`${origin}/books/new#book=`)} + encodeURIComponent(JSON.stringify(data)));})()`,
  )}`;

/** Reads the book from the URL fragment, which the browser never sends to the server. */
export function bookFromHash(hash: string) {
  if (!PREFIX.test(hash)) return null;
  try {
    return parseStorePage(decodeURIComponent(hash.replace(PREFIX, "")));
  } catch {
    return null;
  }
}
