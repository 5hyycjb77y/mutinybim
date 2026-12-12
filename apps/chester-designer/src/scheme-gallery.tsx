// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Badge, Button, Card, CardContent, CardTitle, Input, Label, MutinyThemeProvider, NativeSelect } from "@permitzip/bim-ui";
import type { ModelViewer3D } from "@permitzip/bim-viewer-3d";
import { badges } from "./scheme-checks";
import { SchemeSession } from "./scheme-session";
import { SchemeThumbnail } from "./scheme-thumbnail";
import { choices, schemeIdea, targets, type Scheme } from "./schemes";
import { shareScheme } from "./share-format";

type Pose = { x: number; y: number; yaw: number; pitch: number };
type Walk = { saved(): { name: string; pose: Pose }[]; restore(pose: Pose): boolean; capture(): Pose | null };
const host = () => (window as Window & { chester?: { walk?: Walk; schemeName?: string } }).chester;
type Actions = { session: SchemeSession; view: (scheme?: Scheme) => void };

function Fork({ session, close }: { session: SchemeSession; close(): void }) {
  const [draft, setDraft] = useState(() => structuredClone(session.current));
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  return <form onSubmit={event => {
    event.preventDefault();
    try { session.fork(draft, name); close(); }
    catch { setError("Choose a unique name and check browser storage. Your copy was not saved."); }
  }}>
    <Label>Design name · private to this browser
      <Input autoComplete="off" required maxLength={44} value={name} onChange={e => setName(e.currentTarget.value)}/>
    </Label>
    {draft.edits.map((edit, index) => <Label key={edit.kind}>{targets[edit.kind]}
      <NativeSelect value={edit.value} onChange={event => {
        const next = structuredClone(draft);
        next.edits[index].value = event.currentTarget.value as typeof edit.value;
        setDraft(next);
      }}>
        {choices[edit.kind].map(value => <option key={value}>{value}</option>)}
      </NativeSelect>
    </Label>)}
    <small>Modelled alternatives. Every copy starts from the baked house. Manual adjustments are stored on this device.</small>
    {error && <div role="alert">{error}</div>}
    <div className="sc-actions"><Button type="submit">Save copy</Button>
      <Button type="button" onClick={close}>Cancel</Button></div>
  </form>;
}

function useUpdates(session: SchemeSession) {
  const [, update] = useState(0);
  useEffect(() => {
    const refresh = () => update(n => n + 1);
    const stop = session.subscribe(refresh);
    window.addEventListener("chester:standpoints", refresh);
    return () => { stop(); window.removeEventListener("chester:standpoints", refresh); };
  }, [session]);
}

function Viewpoints() {
  const places = host()?.walk?.saved() ?? [];
  const [warning, warn] = useState(false);
  if (!places.length) return null;
  return <Label>Stand here
    <NativeSelect value="" onChange={e => {
      const place = places[Number(e.currentTarget.value)];
      if (place) warn(!host()?.walk?.restore(place.pose));
    }}>
      <option value="" disabled>Choose a saved view</option>
      {places.map((place, i) => <option key={i} value={i}>{place.name}</option>)}
    </NativeSelect>
    {warning && <small role="alert">This viewpoint is unavailable in the current design.</small>}
  </Label>;
}

export function Gallery({ session, view }: Actions) {
  useUpdates(session);
  const [editing, edit] = useState(false);
  const scheme = session.current;
  const p = session.get(scheme), problem = session.problem(scheme);
  const active = session.active === scheme;
  const results = badges(p?.evidence);
  return <section aria-label="Whole-house schemes">
    <Card><CardContent>
      <div className="sc-title">
        <CardTitle>{editing ? "Fork design" : "Design schemes"}</CardTitle>
        {session.active && !editing && <Button onClick={() => view()}>My house</Button>}
      </div>
      {editing ? <Fork key={scheme.name} session={session} close={() => edit(false)}/> : <>
        <div className="sc-picker">
          <Button aria-label="Previous scheme" onClick={() => session.browse(session.cursor - 1)}>‹</Button>
          <NativeSelect aria-label="Browse schemes" value={session.cursor} onChange={e => session.browse(Number(e.currentTarget.value))}>
            {session.list.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
          </NativeSelect>
          <Button aria-label="Next scheme" onClick={() => session.browse(session.cursor + 1)}>›</Button>
        </div>
        <article key={scheme.name} aria-label={scheme.name}>
          <div className="sc-picture">{p ? <SchemeThumbnail model={p.state} title={scheme.name}/>
            : <span role="status">{problem ?? "Preparing modelled cutaway…"}</span>}</div>
          <strong>{scheme.name}</strong>
          <div>{schemeIdea(scheme)}</div>
          <div className="sc-badges">{results.map(row => <Badge key={row.label} data-result={row.status}>
            <span>{row.label}</span>{row.status}
          </Badge>)}</div>
          <div className="sc-actions">
            <Button disabled={active || !!problem} onClick={() => view(scheme)}>{active ? "Viewing" : "View here"}</Button>
            <Button onClick={() => edit(true)}>Fork &amp; edit</Button>
          </div>
          <details>
            <summary>Design choices and checks</summary>
            <small>Modelled study · {p?.changed ? "working copy edited after applying these choices" : "starting choices"}</small>
            {scheme.edits.map(e => <div key={e.kind}><b>{targets[e.kind]}</b> · {e.value}</div>)}
            {results.map(row => <p key={row.label}><b>{row.label} · {row.status}</b><br/>{row.reason}</p>)}
            {p?.cautions.map(line => <p key={line}>{line}</p>)}
          </details>
        </article>
        <Viewpoints/>
        {session.notice && <small role="status">{session.notice}</small>}
      </>}
    </CardContent></Card>
  </section>;
}

function QuickSwap({ session, view }: Actions) {
  useUpdates(session);
  return <NativeSelect aria-label="Switch scheme at this spot" value={session.active?.name ?? ""} onChange={e => {
    const name = e.currentTarget.value;
    view(session.list.find(item => item.name === name));
  }}>
    <option value="">{session.active ? "My house" : "Compare"}</option>
    {session.list.map(item => <option key={item.name} value={item.name} disabled={!!session.problem(item)}>{item.name}</option>)}
  </NativeSelect>;
}

/** Read the old frame once, in the same turn as render. Do not enable preserveDrawingBuffer
 * or retain a second WebGL context. The image lives only until the fade finishes. */
function previousFrame(viewer: ModelViewer3D) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const copy = document.createElement("canvas");
  try {
    const source = viewer.renderer.domElement;
    const camera = (viewer as unknown as { camera(): import("three").Camera }).camera();
    viewer.renderer.render(viewer.scene, camera);
    const scale = Math.min(1, 1600 / Math.max(source.width, source.height));
    copy.width = Math.round(source.width * scale);
    copy.height = Math.round(source.height * scale);
    const ctx = copy.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(source, 0, 0, copy.width, copy.height);
    copy.setAttribute("aria-hidden", "true");
    copy.className = "sc-fade";
    source.after(copy);
    return copy;
  } catch { copy.remove(); return; }
}

export function mountSchemes(session: SchemeSession, viewer: ModelViewer3D) {
  const card = document.createElement("div"), walk = document.createElement("div");
  walk.id = "scheme-compare";
  const css = document.createElement("style");
  css.textContent = `
    .sc-gallery { color:var(--mutiny-text); font:1rem/1.38 var(--mutiny-font-body); overflow-wrap:anywhere; }
    .sc-gallery [data-slot="card"] { background:var(--mutiny-panel); padding:.72rem; margin-bottom:1rem; border:1px solid var(--mutiny-border); border-radius:var(--mutiny-radius); }
    .sc-gallery :is([data-slot="card-content"], article, form, label) { display:grid; grid-template-columns:minmax(0,1fr); gap:.55rem; }
    .sc-gallery [data-slot="card-title"] { font:600 1.22rem/1.12 var(--mutiny-font-heading); }
    .sc-gallery .sc-title,.sc-gallery .sc-actions { display:flex; justify-content:space-between; align-items:center; gap:.45rem; }
    .sc-gallery .sc-picker { display:grid; grid-template-columns:44px minmax(0,1fr) 44px; gap:.28rem; }
    .sc-gallery :is(button,input,select) { min-width:0; width:100%; min-height:44px; font:inherit; white-space:normal; text-overflow:ellipsis; padding:.42rem; border:1px solid var(--mutiny-border); border-radius:var(--mutiny-radius); background:var(--mutiny-field); color:var(--mutiny-text); }
    .sc-gallery button,.sc-gallery select { cursor:pointer; touch-action:manipulation; }
    .sc-gallery .sc-picker button { font-size:1.55rem; line-height:1; }
    .sc-gallery .sc-title button { width:auto; }
    .sc-gallery .sc-actions button:first-child { background:var(--mutiny-accent); color:var(--mutiny-accent-foreground); border-color:var(--mutiny-accent); }
    .sc-gallery button:disabled { cursor:default; }
    .sc-gallery .sc-picture { display:grid; align-items:center; background:var(--mutiny-subtle); padding:.4rem; border-radius:var(--mutiny-radius); }
    .sc-gallery .sc-picture svg { width:100%; height:8.8rem; }
    .sc-gallery .sc-badges { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.32rem; }
    .sc-gallery [data-result] { display:grid; min-width:0; white-space:normal; align-content:center; padding:.22rem .4rem; font-weight:600; font-size:.89rem; border-radius:var(--mutiny-radius); background:var(--mutiny-subtle); color:var(--mutiny-text); }
    .sc-gallery [data-result] span { font-weight:400; color:var(--mutiny-muted); }
    .sc-gallery [data-result="fail"],.sc-gallery [role="alert"] { color:var(--mutiny-danger); }
    .sc-gallery [data-result="pass"] { background:var(--mutiny-accent-subtle); }
    .sc-gallery summary { min-height:44px; padding:.75rem 0; cursor:pointer; border-top:1px solid var(--mutiny-border); }
    .sc-gallery small { color:var(--mutiny-muted); }
    .sc-gallery :focus-visible { outline:2px solid var(--mutiny-focus-ring); outline-offset:1px; }
    #scheme-compare { display:none; position:fixed; z-index:7; top:max(10px,env(safe-area-inset-top)); right:10px; width:min(12rem,32vw); }
    body.walking #scheme-compare { display:block; }
    body.walking:not(:has(.walk-controls)) #walkhint { top:64px; }
    .sc-fade { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
    @media (max-width:760px) {
      .sc-gallery .sc-picture svg { height:6rem; }
      .sc-gallery :is(input,select) { font-size:16px; }
      .sc-gallery .sc-actions { grid-row:4; }
    }
  `;
  document.head.append(css);
  document.body.append(walk);
  let pending = false;
  function view(scheme?: Scheme) {
    if (pending || session.active === scheme) return;
    if (scheme && !session.prepare(scheme)) return;
    const walkApi = host()?.walk, pose = walkApi?.capture();
    const copy = previousFrame(viewer);
    pending = true;
    try {
      session.select(scheme);
      // setAuthored retains the live camera. Only ask the walk adapter to recover an unexpected drift.
      const now = walkApi?.capture();
      if (pose && now && (pose.x !== now.x || pose.y !== now.y || pose.yaw !== now.yaw || pose.pitch !== now.pitch)) walkApi?.restore(pose);
    } finally {
      pending = false;
      if (copy) requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!copy.animate) { copy.remove(); return; }
        const fade = copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 410, easing: "ease-out", fill: "forwards" });
        fade.onfinish = fade.oncancel = () => copy.remove();
      }));
    }
  }

  const color = document.getElementById("panel")?.dataset.mutinyScheme === "dark" ? "dark" : "system";
  createRoot(card).render(<MutinyThemeProvider className="sc-gallery" colorScheme={color}><Gallery session={session} view={view}/></MutinyThemeProvider>);
  createRoot(walk).render(<MutinyThemeProvider className="sc-gallery" colorScheme={color}><QuickSwap session={session} view={view}/></MutinyThemeProvider>);

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(() => {
      scheduled = false;
      const target = [session.current, ...session.list.slice(0, 4)].find(s => !session.get(s)?.evidence && !session.problem(s));
      if (!target) return;
      if (document.hidden || viewer.gameWalking() || !card.isConnected) return;
      session.prepare(target);
      schedule();
    }, 125);
  }
  session.subscribe(schedule);
  window.addEventListener("visibilitychange", schedule);
  viewer.onGameWalkChange(on => { if (!on) schedule(); });
  let previous: Scheme | null | undefined = null;
  function publish() {
    if (previous === session.active) return;
    previous = session.active;
    const name = previous ? shareScheme(previous).name : "My house";
    const api = host();
    if (api) api.schemeName = name;
    window.dispatchEvent(new CustomEvent("chester:scheme", { detail: { name } }));
  }
  return { publish, show(panel: HTMLElement) { panel.prepend(card); schedule(); } };
}
