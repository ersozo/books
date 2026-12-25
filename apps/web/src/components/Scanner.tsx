import { normalizeIsbn } from "@books/shared";
import { useEffect, useRef, useState } from "react";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

// Serve the decoder ourselves; by default it is fetched from a public CDN.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

function cameraError(error: unknown): string {
  if (!window.isSecureContext) return "Kamera yalnızca HTTPS üzerinden çalışır. ISBN'i elle yazabilirsin.";
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Kamera izni verilmedi. Tarayıcı ayarlarından izin ver veya ISBN'i elle yaz.";
  }
  return "Kamera açılamadı. ISBN'i elle yazabilirsin.";
}

export function Scanner({ onScan, onClose }: { onScan: (isbn: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    let stopped = false;
    let stream: MediaStream | undefined;

    const run = async () => {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 } },
      });
      const el = video.current;
      if (stopped || !el) return stream.getTracks().forEach((t) => t.stop());
      el.srcObject = stream;
      await el.play();

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      while (!stopped) {
        if (el.videoWidth) {
          canvas.width = el.videoWidth;
          canvas.height = el.videoHeight;
          ctx.drawImage(el, 0, 0);
          const results = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
            formats: ["EAN13"],
          });
          // Other EAN-13 codes, such as price labels, are not ISBNs.
          const isbn = results.map((r) => normalizeIsbn(r.text)).find(Boolean);
          if (isbn && !stopped) return onScanRef.current(isbn);
        }
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    };
    run().catch((e) => {
      if (!stopped) setError(cameraError(e));
    });

    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <dialog ref={dialog} className="scanner" onClose={onClose} aria-label="Barkod okut">
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="viewfinder">
          <video ref={video} playsInline muted />
        </div>
      )}
      {!error && <p>Kitabın arkasındaki barkodu kameraya göster.</p>}
      <button type="button" onClick={onClose}>
        Kapat
      </button>
    </dialog>
  );
}
