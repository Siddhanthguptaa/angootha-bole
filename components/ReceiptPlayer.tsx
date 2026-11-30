"use client";

import { useRef, useState } from "react";
import { Square } from "lucide-react";
import type { Say } from "@/lib/flow/session";
import { VoiceEngine } from "@/lib/voice/engine";
import { Thumbprint } from "./Thumb";

export function ReceiptPlayer({
  sessionId, lines, mode, label, stopLabel,
}: { sessionId: string; lines: Say[]; mode: "sarvam" | "browser"; label: string; stopLabel: string }) {
  const engine = useRef<VoiceEngine | null>(null);
  const [playing, setPlaying] = useState(false);

  async function toggle() {
    if (playing) {
      engine.current?.stopSpeaking();
      setPlaying(false);
      return;
    }
    // Speech only: the receipt never opens the microphone.
    engine.current ??= new VoiceEngine(sessionId, mode, { onUtterance: () => undefined, onSilence: () => undefined, onStatus: () => undefined });
    setPlaying(true);
    await engine.current.speak(lines);
    setPlaying(false);
  }

  return (
    <button
      onClick={toggle}
      className="flex min-h-[72px] w-full items-center justify-center gap-3 rounded-lg bg-peacock text-[24px] font-extrabold text-sheet shadow-[0_8px_18px_-10px_rgba(7,71,93,.9)]"
    >
      {playing ? <Square size={24} fill="currentColor" strokeWidth={0} /> : <Thumbprint size={32} />}
      {playing ? stopLabel : label}
    </button>
  );
}
