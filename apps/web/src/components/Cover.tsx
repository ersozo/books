import { useState } from "react";

const COLORS = ["#12403c", "#7a2e1d", "#2c4a7c", "#5b3a66", "#6b5a1e", "#1f5c3a"];

/** The cover image, or a plain coloured cover with the title when there is none. */
export function Cover({ id, title, url }: { id: number; title: string; url: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (url && url !== failedUrl) {
    return (
      <img
        className="cover"
        src={url}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
      />
    );
  }
  return (
    <div className="cover blank" style={{ background: COLORS[id % COLORS.length] }} aria-hidden="true">
      <span>{title}</span>
    </div>
  );
}
