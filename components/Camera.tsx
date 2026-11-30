"use client";

import { useEffect, useRef, useState } from "react";
import { Camera as CameraIcon, ImageUp } from "lucide-react";
import type { Lang } from "@/lib/types";
import { assessAndCompress, type Quality } from "@/lib/client/image";
import { UI } from "./labels";

/** Live camera with a page frame guide; falls back to the phone's own picker. */
export function Camera({ lang, onPhoto, busy }: { lang: Lang; busy: boolean; onPhoto: (jpeg: Blob, q: Quality) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [live, setLive] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const t = UI[lang];

  useEffect(() => {
    let stream: MediaStream | null = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } },
          audio: false,
        });
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play();
          setLive(true);
        }
      } catch (e) {
        setErr((e as Error).message);
      }
    })();
    return () => stream?.getTracks().forEach((tr) => tr.stop());
  }, []);

  async function snap() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    const { quality, jpeg } = await assessAndCompress(c);
    onPhoto(jpeg, quality);
  }

  async function picked(f: File | undefined) {
    if (!f) return;
    const { quality, jpeg } = await assessAndCompress(f);
    onPhoto(jpeg, quality);
  }

  return (
    <div className="sheet px-4 pb-5 pt-8">
      <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-md bg-ink" style={{ aspectRatio: "3 / 4" }}>
        {!err && <video ref={video} playsInline muted className="h-full w-full object-cover" />}
        {live && (
          <div className="pointer-events-none absolute inset-[7%]" aria-hidden>
            {["left-0 top-0 border-l-[6px] border-t-[6px]", "right-0 top-0 border-r-[6px] border-t-[6px]", "left-0 bottom-0 border-l-[6px] border-b-[6px]", "right-0 bottom-0 border-r-[6px] border-b-[6px]"].map((c) => (
              <span key={c} className={`absolute h-12 w-12 border-marigold ${c}`} />
            ))}
          </div>
        )}
        <p className="absolute inset-x-0 bottom-0 bg-ink/70 px-4 py-2 text-center text-[17px] font-bold text-sheet">{t.photo_hint}</p>
        {!live && (
          <div className="absolute inset-0 flex items-center justify-center text-sheet/70">
            <CameraIcon size={56} strokeWidth={1.6} aria-hidden />
          </div>
        )}
      </div>
      <div className="mx-auto mt-4 flex w-full max-w-md gap-3">
        {live && (
          <button
            onClick={snap}
            disabled={busy}
            className="flex min-h-[72px] flex-1 items-center justify-center gap-3 rounded-lg bg-vermilion text-[26px] font-extrabold text-sheet shadow-[0_8px_18px_-10px_rgba(120,20,10,.8)] active:translate-y-px disabled:opacity-50"
          >
            <CameraIcon size={30} strokeWidth={2.4} aria-hidden /> {t.take_photo}
          </button>
        )}
        <button
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          aria-label={t.choose_photo}
          className={`flex min-h-[72px] items-center justify-center gap-2 rounded-lg border-[3px] border-vermilion font-extrabold text-vermilion disabled:opacity-50 ${live ? "w-[72px]" : "flex-1 text-[24px]"}`}
        >
          <ImageUp size={28} strokeWidth={2.4} aria-hidden /> {!live && t.choose_photo}
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => picked(e.target.files?.[0])} />
      </div>
    </div>
  );
}
