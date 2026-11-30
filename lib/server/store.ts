// Session + file storage.
//  • Local / single server: files under ./.data
//  • Vercel: private Vercel Blob (set BLOB_READ_WRITE_TOKEN by connecting a Blob store to the project).
//    Vercel's filesystem is per-instance and temporary, so it can't hold sessions.
// Session reads bypass the Blob cache so every request sees the latest state.

import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { get as blobGet, list as blobList, put as blobPut } from "@vercel/blob";
import type { Session } from "../flow/session";

const blobEnabled = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const ROOT = process.env.VERCEL ? "/tmp/angootha" : path.join(process.cwd(), ".data");
const SESS = path.join(ROOT, "sessions");
const FILES = path.join(ROOT, "files");
const TTS = path.join(ROOT, "tts-cache");

const safe = (s: string) => {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(s)) throw new Error("bad id");
  return s;
};
const safeName = (s: string) => {
  if (!/^[a-zA-Z0-9_.-]{1,96}$/.test(s) || s.includes("..")) throw new Error("bad file name");
  return s;
};

export function newId(bytes = 9): string {
  return crypto.randomBytes(bytes).toString("base64url").replace(/[^a-zA-Z0-9]/g, "x");
}

export function sha256(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

// ───────────── blob helpers ─────────────

async function bput(pathname: string, data: Buffer | string, contentType: string): Promise<void> {
  await blobPut(pathname, data, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType });
}

async function bget(pathname: string, fresh = true): Promise<Buffer | null> {
  try {
    const r = await blobGet(pathname, { access: "private", useCache: !fresh });
    if (!r || r.statusCode !== 200) return null;
    return Buffer.from(await new Response(r.stream).arrayBuffer());
  } catch {
    return null;
  }
}

// ───────────── sessions ─────────────

export async function saveSession(s: Session): Promise<void> {
  const body = JSON.stringify(s);
  if (blobEnabled()) return bput(`sessions/${safe(s.id)}.json`, body, "application/json");
  await fs.mkdir(SESS, { recursive: true });
  const file = path.join(SESS, `${safe(s.id)}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, body);
  await fs.rename(tmp, file);
}

export async function getSession(id: string): Promise<Session | null> {
  try {
    const raw = blobEnabled() ? await bget(`sessions/${safe(id)}.json`) : await fs.readFile(path.join(SESS, `${safe(id)}.json`));
    return raw ? (JSON.parse(raw.toString("utf8")) as Session) : null;
  } catch {
    return null;
  }
}

async function sessionIds(): Promise<string[]> {
  if (blobEnabled()) {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await blobList({ prefix: "sessions/", cursor, limit: 1000 });
      for (const b of page.blobs) ids.push(b.pathname.replace(/^sessions\//, "").replace(/\.json$/, ""));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return ids;
  }
  try {
    return (await fs.readdir(SESS)).filter((n) => n.endsWith(".json")).map((n) => n.replace(/\.json$/, ""));
  } catch {
    return [];
  }
}

export async function listSessions(): Promise<Session[]> {
  const all = await Promise.all((await sessionIds()).map((id) => getSession(id)));
  return all.filter((s): s is Session => !!s).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function sessionByToken(token: string): Promise<Session | null> {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(token)) return null;
  return (await listSessions()).find((s) => s.receiptToken === token) ?? null;
}

// ───────────── files (photos, audio, extraction record) ─────────────

const TYPES: Record<string, string> = {
  jpg: "image/jpeg", png: "image/png", webp: "image/webp", wav: "audio/wav", webm: "audio/webm", ogg: "audio/ogg", json: "application/json",
};

export async function saveFile(sessionId: string, name: string, data: Buffer): Promise<{ name: string; sha256: string }> {
  if (blobEnabled()) {
    await bput(`files/${safe(sessionId)}/${safeName(name)}`, data, TYPES[name.split(".").pop() ?? ""] ?? "application/octet-stream");
  } else {
    const dir = path.join(FILES, safe(sessionId));
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, safeName(name)), data);
  }
  return { name, sha256: sha256(data) };
}

export async function readFile(sessionId: string, name: string): Promise<Buffer | null> {
  if (blobEnabled()) return bget(`files/${safe(sessionId)}/${safeName(name)}`, false); // files never change
  try {
    return await fs.readFile(path.join(FILES, safe(sessionId), safeName(name)));
  } catch {
    return null;
  }
}

/** Tiny serial lock per session (per server instance) so concurrent events don't clobber each other. */
const locks = new Map<string, Promise<unknown>>();
export async function withSessionLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(id) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  locks.set(id, run.catch(() => undefined));
  return run;
}

// ───────────── TTS cache (same sentence → same audio; best effort) ─────────────

export async function ttsCacheGet(key: string): Promise<Buffer | null> {
  if (blobEnabled()) return bget(`tts/${key}.mp3`, false);
  try {
    return await fs.readFile(path.join(TTS, `${key}.bin`));
  } catch {
    return null;
  }
}
export async function ttsCachePut(key: string, data: Buffer): Promise<void> {
  try {
    if (blobEnabled()) return await bput(`tts/${key}.mp3`, data, "audio/mpeg");
    await fs.mkdir(TTS, { recursive: true });
    await fs.writeFile(path.join(TTS, `${key}.bin`), data);
  } catch (e) {
    console.warn("tts cache write failed", (e as Error).message);
  }
}
