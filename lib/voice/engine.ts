"use client";
// Browser voice loop.
//  • "sarvam" mode: Silero VAD segments speech → WAV → /api/stt (Saaras). Replies via /api/tts (Bulbul).
//    Barge-in: if the user starts talking while the app is speaking, playback stops at once.
//  • "browser" mode (no Sarvam key): Web Speech API recognition + speechSynthesis. Tap to interrupt.

import type { MicVAD } from "@ricky0123/vad-web";
import type { Say } from "../flow/session";
import type { Lang } from "../types";
import { encodeWav } from "./wav";

/** "silent": no mic, no audio. Lines step through instantly (used by the scripted demo recorder). */
export type VoiceMode = "sarvam" | "browser" | "silent";
export type EngineStatus = "idle" | "speaking" | "listening" | "hearing" | "thinking";

export interface EngineCallbacks {
  onUtterance: (u: { text: string; lang: Lang | null; audioId?: string }) => void;
  onSilence: () => void;
  onStatus: (s: EngineStatus) => void;
  onError?: (msg: string) => void;
  onLevel?: (v: number) => void;
}

const SILENCE_MS = 6000;
const BCP: Record<Lang, string> = { hi: "hi-IN", kn: "kn-IN" };

type MicVADType = MicVAD;

// Minimal Web Speech API typings.
interface SR {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: { 0: { transcript: string }; isFinal: boolean }[] }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
}

export class VoiceEngine {
  private vad: MicVADType | null = null;
  private audio: HTMLAudioElement | null = null;
  private speakingAbort: (() => void) | null = null;
  private listening = false;
  private speaking = false;
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private sr: SR | null = null;
  lang: Lang = "hi";

  constructor(
    private sessionId: string,
    public mode: VoiceMode,
    private cb: EngineCallbacks,
  ) {}

  /** Must be called from a user gesture (tap) so audio + mic are allowed. */
  async start(): Promise<void> {
    if (this.mode === "silent") return;
    this.audio = new Audio();
    this.audio.setAttribute("playsinline", "true");
    // Unlock audio on iOS/Android with a silent play.
    try {
      this.audio.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
      await this.audio.play().catch(() => undefined);
    } catch {}
    if (this.mode === "sarvam") {
      const { MicVAD } = await import("@ricky0123/vad-web");
      this.vad = await MicVAD.new({
        model: "v5",
        baseAssetPath: "/vad/",
        onnxWASMBasePath: "/vad/",
        positiveSpeechThreshold: 0.6,
        negativeSpeechThreshold: 0.45,
        redemptionMs: 1100, // users pause mid-sentence; don't cut them off
        preSpeechPadMs: 300,
        minSpeechMs: 250,
        getStream: () =>
          navigator.mediaDevices.getUserMedia({
            audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          }),
        onSpeechRealStart: () => {
          if (this.speaking) {
            // Barge-in: the user is talking over the app → stop speaking and listen.
            this.stopSpeaking();
            this.listening = true;
          }
          if (this.listening) {
            this.clearSilence();
            this.cb.onStatus("hearing");
          }
        },
        onSpeechEnd: (samples: Float32Array) => {
          if (!this.listening) return;
          this.listening = false;
          this.cb.onStatus("thinking");
          void this.sendAudio(samples);
        },
        onVADMisfire: () => {
          if (this.listening) this.armSilence();
        },
        onFrameProcessed: (p: { isSpeech: number }) => this.cb.onLevel?.(p.isSpeech),
      });
      await this.vad.start();
    } else {
      // Ask for the mic once up front so recognition prompts don't interrupt the flow later.
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach((t) => t.stop());
      } catch {
        this.cb.onError?.("Microphone permission denied");
      }
    }
  }

  private async sendAudio(samples: Float32Array) {
    if (samples.length < 16000 * 0.3) {
      this.cb.onUtterance({ text: "", lang: null });
      return;
    }
    const wav = encodeWav(samples);
    const form = new FormData();
    form.append("audio", wav, "speech.wav");
    form.append("sessionId", this.sessionId);
    try {
      const res = await fetch("/api/stt", { method: "POST", body: form });
      const j = (await res.json()) as { text?: string; lang?: Lang | null; audioId?: string; error?: string };
      if (!res.ok) throw new Error(j.error || `stt ${res.status}`);
      this.cb.onUtterance({ text: j.text ?? "", lang: j.lang ?? null, audioId: j.audioId });
    } catch (e) {
      this.cb.onError?.((e as Error).message);
      this.cb.onUtterance({ text: "", lang: null });
    }
  }

  // ───────── speaking ─────────

  /** Speak lines in order. `onLine(i)` fires as line i starts, so the screen can caption exactly what is heard. */
  async speak(lines: Say[], onLine?: (i: number) => void): Promise<void> {
    if (!lines.length) return;
    this.stopSpeaking();
    this.listening = false;
    this.clearSilence();
    this.speaking = true;
    this.cb.onStatus("speaking");
    let aborted = false;
    this.speakingAbort = () => {
      aborted = true;
    };
    try {
      if (this.mode === "silent") {
        lines.forEach((_, i) => onLine?.(i));
      } else if (this.mode === "sarvam") {
        // Fetch all clips in parallel, play in order.
        const clips = lines.map((l) => this.fetchTts(l));
        for (let i = 0; i < lines.length && !aborted; i++) {
          const url = await clips[i];
          if (aborted) break;
          onLine?.(i);
          if (url) await this.playUrl(url, () => aborted);
          else await this.speakBrowser(lines[i], () => aborted);
        }
        clips.forEach((p) => p.then((u) => u && URL.revokeObjectURL(u)));
      } else {
        for (let i = 0; i < lines.length && !aborted; i++) {
          onLine?.(i);
          await this.speakBrowser(lines[i], () => aborted);
        }
      }
    } finally {
      this.speaking = false;
      this.speakingAbort = null;
      this.cb.onStatus("idle");
    }
  }

  private async fetchTts(l: Say): Promise<string | null> {
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: l.speak, lang: l.lang, sessionId: this.sessionId }),
      });
      if (!res.ok) return null;
      return URL.createObjectURL(await res.blob());
    } catch {
      return null;
    }
  }

  private playUrl(url: string, isAborted: () => boolean): Promise<void> {
    return new Promise((resolve) => {
      const a = (this.audio ??= new Audio());
      const done = () => {
        a.onended = a.onerror = a.onpause = null;
        resolve();
      };
      a.onended = done;
      a.onerror = done;
      a.onpause = () => isAborted() && done();
      a.src = url;
      a.play().catch(done);
    });
  }

  private speakBrowser(l: Say, isAborted: () => boolean): Promise<void> {
    return new Promise((resolve) => {
      if (!("speechSynthesis" in window) || isAborted()) return resolve();
      const u = new SpeechSynthesisUtterance(l.speak);
      u.lang = BCP[l.lang];
      u.rate = 0.9;
      const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith(BCP[l.lang].slice(0, 2)));
      const female = voices.find((v) => /female|swara|heera|kalpana|sapna|google/i.test(v.name));
      if (female ?? voices[0]) u.voice = (female ?? voices[0])!;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      speechSynthesis.speak(u);
    });
  }

  stopSpeaking() {
    this.speakingAbort?.();
    if (this.audio && !this.audio.paused) this.audio.pause();
    if (typeof window !== "undefined" && "speechSynthesis" in window) speechSynthesis.cancel();
    this.speaking = false;
  }

  get isSpeaking() {
    return this.speaking;
  }

  // ───────── listening ─────────

  listen() {
    if (this.mode === "silent") return;
    this.listening = true;
    this.cb.onStatus("listening");
    this.armSilence();
    if (this.mode === "browser") this.startRecognition();
  }

  stopListening() {
    this.listening = false;
    this.clearSilence();
    this.sr?.abort();
    this.cb.onStatus("idle");
  }

  private startRecognition() {
    const Ctor = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR })
      .SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;
    if (!Ctor) {
      this.cb.onError?.("Speech recognition not supported in this browser — use the buttons, or add a Sarvam key.");
      return;
    }
    this.sr?.abort();
    const sr = new Ctor();
    this.sr = sr;
    sr.lang = BCP[this.lang];
    sr.interimResults = false;
    sr.continuous = false;
    sr.maxAlternatives = 1;
    let got = false;
    sr.onspeechstart = () => {
      this.clearSilence();
      this.cb.onStatus("hearing");
    };
    sr.onresult = (e) => {
      const r = e.results[e.results.length - 1];
      if (!r.isFinal) return;
      got = true;
      this.listening = false;
      this.cb.onStatus("thinking");
      this.cb.onUtterance({ text: r[0].transcript, lang: this.lang });
    };
    sr.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      this.cb.onError?.(`speech recognition: ${e.error}`);
    };
    sr.onend = () => {
      // Chrome ends recognition after a few seconds of silence; keep listening until the silence timer fires.
      if (!got && this.listening && this.sr === sr) {
        try {
          sr.start();
        } catch {}
      }
    };
    try {
      sr.start();
    } catch {}
  }

  private armSilence() {
    this.clearSilence();
    this.silenceTimer = setTimeout(() => {
      if (!this.listening) return;
      this.listening = false;
      this.sr?.abort();
      this.cb.onStatus("idle");
      this.cb.onSilence();
    }, SILENCE_MS);
  }

  private clearSilence() {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    this.silenceTimer = null;
  }

  async destroy() {
    this.stopSpeaking();
    this.stopListening();
    await this.vad?.destroy().catch(() => undefined);
  }
}
