import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SAMPLES } from "@/lib/demo/samples";
import { BrandMark } from "@/components/Thumb";

export const metadata = { title: "Sample papers · Angootha Bole" };

export default function Samples() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-vermilion text-sheet">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-3">
          <BrandMark />
          <Link href="/" className="inline-flex min-h-12 items-center gap-1.5 font-bold"><ArrowLeft size={18} /> Home</Link>
        </div>
        <div className="h-1.5 bg-gold" />
      </header>
      <main className="mx-auto w-full max-w-4xl px-5 pb-14 pt-7">
        <h1 className="font-display text-[40px] leading-none">Sample Key Facts Statements</h1>
        <p className="mt-3 max-w-2xl text-[17px] text-ink">
          Synthetic papers from a fictional lender, used for the demo and for testing how accurately papers are read. Print
          one, or show it on a second screen, and photograph it during a session.
        </p>
        <div className="mt-8 grid gap-7 sm:grid-cols-2">
          {SAMPLES.map((s) => (
            <figure key={s.id} className="sheet px-3 pb-4 pt-8">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/samples/${s.id}.png`} alt={`${s.id} sample paper`} className="w-full rounded" />
              <figcaption className="mt-3 px-1">
                <p className="font-extrabold">{s.id}</p>
                <p className="text-[15px] text-ink-soft">{s.purpose}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </main>
    </div>
  );
}
