// Tell Mike: a note from her, plus her design as it stands, in one dated file. By default it downloads (she emails or
// texts it, like Save to file). Built with --feedback <url>, it is POSTed to Mike's Worker instead (FEEDBACK.md), and
// falls back to the download if the Worker can't be reached. The file is a design file with a note on top, so
// Open file reads it straight back.
import type { Saved } from "./store";

declare const __FEEDBACK_URL__: string;
export const FEEDBACK_URL = typeof __FEEDBACK_URL__ === "string" ? __FEEDBACK_URL__ : "";

export interface Note extends Saved { note: { text: string; room?: string; looking?: string; sentAt: string } }

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const stamp = (iso: string) => iso.slice(0, 16).replace(/[T:]/g, "-");

export function noteFile(n: Note) {
  const blob = new Blob([JSON.stringify(n)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = `519-chester-note-for-mike-${stamp(n.note.sentAt)}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function sendNote(n: Note): Promise<"sent" | "saved"> {
  if (FEEDBACK_URL) {
    try {
      const r = await fetch(FEEDBACK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(n), credentials: "include" });
      if (r.ok) return "sent";
    } catch { /* fall through to the file */ }
  }
  noteFile(n);
  return "saved";
}

/**
 * The little window: a box for her words and one button. `design()` is the same thing Save to file writes; `where()`
 * says which room she's in, so Mike knows what she was looking at. `done(how)` tells her what happened.
 */
export function openTellMike(design: () => Saved, where: () => { room?: string; looking?: string }, done: (how: "sent" | "saved") => void, prefill = "") {
  document.getElementById("tell")?.remove();
  const box = document.createElement("div"); box.id = "tell"; box.className = "glass";
  const how = FEEDBACK_URL ? "It goes straight to Mike, with your design as it is right now." : "It saves one file with your note and your design as it is right now. Email or text it to Mike.";
  box.innerHTML = `<div class="k">Tell Mike</div>
    <div class="small">What do you love, what's wrong, what's missing? ${esc(how)}</div>
    <textarea id="tell-q" placeholder="The sofa feels too far from the fire. Can I try the dining table by the window?"></textarea>
    <div class="btns"><button class="btn primary" id="tell-go">${FEEDBACK_URL ? "Send to Mike" : "Save for Mike"}</button><button class="btn" id="tell-x">Not now</button></div>`;
  document.body.appendChild(box);
  const q = box.querySelector("#tell-q") as HTMLTextAreaElement; q.value = prefill; q.focus();
  (box.querySelector("#tell-x") as HTMLButtonElement).onclick = () => box.remove();
  (box.querySelector("#tell-go") as HTMLButtonElement).onclick = async () => {
    const text = q.value.trim();
    if (!text) { q.placeholder = "A few words first: what should Mike know?"; q.focus(); return; }
    const go = box.querySelector("#tell-go") as HTMLButtonElement; go.disabled = true; go.textContent = FEEDBACK_URL ? "Sending…" : "Saving…";
    const sentAt = new Date().toISOString();
    const n: Note = { ...design(), savedAt: sentAt, note: { text: text.slice(0, 5000), ...where(), sentAt } };
    const r = await sendNote(n);
    box.remove(); done(r);
  };
}
