// Her edits stay in her browser (IndexedDB), and go to Mike as a file: Save to file writes one .json with the
// current house and her options; Open file reads one back. No server ever sees them.
import type { ModelState } from "@permitzip/bim-kernel";

export interface Saved {
  /** Local comparison context only. Omitted from Share and file export. */
  comparison?: import("./scheme-session").SavedComparison;
  app: "519-chester-designer"; version: 1; savedAt: string; current: ModelState; appliedTape?: readonly import("./applied-tape").AppliedTape[]; options: Partial<Record<"A" | "B" | "C", { state: ModelState; appliedTape?: readonly import("./applied-tape").AppliedTape[]; note: string; savedAt: string }>>; /** The Circuits tab's map (src/circuits.ts), when there is one. */ circuits?: unknown; /** The stamp of the baked house this copy was made from (src/fresh.ts). */ baked?: string }

const DB = "chester-designer", STORE = "kv", KEY = "work";
function db(): Promise<IDBDatabase> {
  return new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, no) => { const r = fn(d.transaction(STORE, mode).objectStore(STORE)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}

// Kept as JSON text: the kernel's model objects don't survive the browser's structured clone.
export async function load(): Promise<Saved | null> { try { const t = await tx<string | undefined>("readonly", s => s.get(KEY)); return typeof t === "string" ? JSON.parse(t) : null; } catch { return null; } }
export async function save(w: Saved): Promise<boolean> { try { await tx("readwrite", s => s.put(JSON.stringify(w), KEY)); return true; } catch { return false; } }
export async function forget(): Promise<void> { try { await tx("readwrite", s => s.delete(KEY)); } catch { /* nothing kept */ } }

export function download(w: Saved) {
  saveBlob(new Blob([JSON.stringify(w)], { type: "application/json" }), `519-chester-design-${w.savedAt.slice(0, 16).replace(/[T:]/g, "-")}.json`);
}

/** Save to file's one path out of the browser: a download, nothing uploaded. Render this view saves through it too. */
export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

/** A design file she (or Mike) saved, or a bare Mutiny model file. */
export function parseFile(text: string): Saved {
  const j = JSON.parse(text);
  if (j?.app === "519-chester-designer" && j.current?.elements) return j as Saved;
  if (j?.elements && Array.isArray(j.connections)) return { app: "519-chester-designer", version: 1, savedAt: new Date().toISOString(), current: j, options: {} };
  throw new Error("That file isn't a 519 Chester design.");
}
