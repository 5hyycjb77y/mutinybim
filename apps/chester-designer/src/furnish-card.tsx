import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, MutinyThemeProvider, NativeSelect } from "@permitzip/bim-ui";
import { catalogue, round, sized, solids, typical, type Design, type Size } from "./furnish-catalogue";
import { prepare, schemeRequest, type Request } from "./furnish-context";
import { attachTools, type Readout, type Tools } from "./furnish-gestures";
import { guidance, summarize } from "./furnish-halos";
import { schedule } from "./furnish-model";
import { panelScheme } from "./panel-scheme";

const styles = `
#panel .furnish { margin-bottom:1rem; font-family:var(--mutiny-font-body); color:var(--mutiny-text); overflow-wrap:anywhere }
#panel .furnish [data-slot=card] { padding:.8rem; background:var(--mutiny-panel); border:1px solid var(--mutiny-border); border-radius:var(--mutiny-radius) }
#panel .furnish :is([data-slot=card],[data-slot=card-content],.f-fields,.f-row) { display:grid; gap:.55rem; grid-template-columns:minmax(0,1fr) }
#panel .furnish [data-slot=card-title] { font:700 1.22rem var(--mutiny-font-heading); color:var(--mutiny-text) }
#panel .furnish :is(small,[data-slot=card-description]) { display:block; color:var(--mutiny-muted) }
#panel .furnish :is(button,select,input,summary) { font-size:1rem; min-height:44px; width:100%; min-width:0; padding:.5rem; border:1px solid var(--mutiny-border); border-radius:var(--mutiny-radius); background:var(--mutiny-field); color:var(--mutiny-text); white-space:normal }
#panel .furnish :is(button,summary) { cursor:pointer; font-weight:600 }
#panel .furnish .f-row { grid-template-columns:repeat(2,minmax(0,1fr)) }
#panel .furnish .f-fields { grid-template-columns:repeat(3,minmax(0,1fr)) }
#panel .furnish .f-fields label { min-width:0; font-size:.85rem }
#panel .furnish .f-main { background:var(--mutiny-accent); color:var(--mutiny-accent-foreground); touch-action:none; user-select:none; cursor:grab }
#panel .furnish button:disabled { opacity:.6; cursor:default }
#panel .furnish :focus-visible { outline:2px solid var(--mutiny-focus-ring) }
#panel .furnish .f-live { padding:.65rem; background:var(--mutiny-accent-subtle); border-radius:var(--mutiny-radius); border-inline-start:.28rem solid var(--mutiny-selection) }
#panel .furnish [data-verdict="fail"] { border-color:var(--mutiny-warning); font-weight:bold }
#panel .furnish [data-verdict="fail"] [data-slot=badge] { background:var(--mutiny-danger); color:var(--mutiny-danger-foreground); border-radius:var(--mutiny-radius); padding:.1rem .3rem }
#panel .furnish .f-finding { padding:.55rem .15rem; border-bottom:1px solid var(--mutiny-border) }
#panel .furnish .f-sample { display:grid; gap:.5rem; grid-template-columns:4.25rem minmax(0,1fr); align-items:center }
#panel .furnish .f-live[data-verdict="not proven"] { background:var(--mutiny-subtle); border-color:var(--mutiny-muted) }
#panel .furnish .f-live[data-verdict="fail"] { background:var(--mutiny-field); border-color:var(--mutiny-warning) }
#panel .furnish .f-preview { width:100%; height:64px; color:var(--mutiny-selection); background:var(--mutiny-subtle); border-radius:var(--mutiny-radius) }
.f-schedule { display:none }
@media print {
  html:has(.f-schedule),body:has(>.f-schedule) { height:auto; overflow:visible; color:black; background:white }
  body:has(>.f-schedule)>:not(.f-schedule) { display:none!important }
  .f-schedule { display:block; font:11pt/1.5 sans-serif; overflow-wrap:anywhere }
  .f-schedule table { width:100%; border-collapse:collapse }
  .f-schedule tr { break-inside:avoid }
  .f-schedule th,.f-schedule td { text-align:left; padding:.4rem; border-bottom:1px solid }
}
`;

// Project the same solids as the model. No downloaded pictures or hidden renderer.
function Sample({ design }: { design: Design }) {
  const shapes = solids(design);
  const scale = 54 / Math.max(design.width + .54 * design.depth, design.height + .4 * design.depth);
  const origin = Math.min(...shapes.map(p => p.base)) + design.height / 2;
  const xy = (x: number, y: number, z: number) => [32 + (y - x * .54) * scale, 32 + (origin - z + x * .4) * scale].join(",");
  return <svg viewBox="0 0 64 64" className="f-preview" role="img" aria-label={design.label + " · modelled preview"}
    stroke="var(--mutiny-text)" strokeLinejoin="round" strokeWidth=".65">
    {shapes.sort((a, b) => a.base - b.base || a.x - b.x).map((p, i) => {
      const a = p.x - p.depth / 2, b = p.x + p.depth / 2;
      const left = p.y - p.width / 2, right = p.y + p.width / 2;
      const top = p.base + p.height;
      const ring = (z: number) => Array.from({ length: p.shape === "box" ? 4 : 24 }, (_, k) => {
        if (p.shape === "box") return xy(k < 2 ? a : b, k === 0 || k === 3 ? left : right, z);
        const t = k * Math.PI / 12;
        return xy(p.x + Math.sin(t) * p.depth / 2, p.y + Math.cos(t) * p.width / 2, z);
      });
      const hi = ring(top), lo = ring(p.base);
      return <g key={i}>
        {p.shape === "box" ? <>
          <polygon points={[hi[1], hi[2], lo[2], lo[1]].join(" ")} fill="currentColor"/>
          <polygon points={[hi[2], hi[3], lo[3], lo[2]].join(" ")} fill="var(--mutiny-accent-subtle)"/>
        </> : <polygon points={[...hi.slice(12), hi[0], ...lo.slice(0, 13)].join(" ")} fill="var(--mutiny-accent-subtle)"/>}
        <polygon points={hi.join(" ")} fill="var(--mutiny-field)"/>
      </g>;
    })}
  </svg>;
}

function PrintSchedule({ list, name }: { list: ReturnType<typeof schedule>; name: string }) {
  return createPortal(<article className="f-schedule">
    <h1>519 Chester · {name}</h1>
    <p>Modelled furniture schedule · {list.total} pieces. Sizes in millimetres, across × deep × high.
      Catalogue sizes are assumed until checked with a tape.</p>
    <table><thead><tr><th>Room</th><th>Piece</th><th>Modelled size</th><th>Qty</th></tr></thead>
      <tbody>{list.rows.map((r, i) => <tr key={i}><td>{r.room}</td><td>{r.name}</td><td>{r.size}</td><td>{r.quantity}</td></tr>)}</tbody>
    </table>
  </article>, document.body);
}

let current = catalogue[0], rotation = 0;
let schemeName = "Current design";

export function connectFurniture(active: Tools["house"]) {
  window.addEventListener("chester:furnish", event => {
    const detail = (event as CustomEvent<Request>).detail;
    // Only stage scheme changes against a detached version. The live editor uses the checked controls.
    if (detail?.house && detail.house !== active) schemeRequest(detail);
  });
  window.addEventListener("chester:scheme", event => {
    const name = (event as CustomEvent<{ name?: string }>).detail?.name;
    schemeName = typeof name === "string" && name.trim() ? name.trim().slice(0, 44) : "Current design";
  });
}

interface Props { tools: Tools; selected: string | null; scheme: "light" | "dark" }
export function FurnitureCard({ tools, selected, scheme }: Props) {
  const data = useMemo(() => prepare(tools.house), [tools]);
  const [draft, setDraft] = useState<Design>(current);
  const [turn, setTurn] = useState(rotation);
  const [mode, setMode] = useState(tools.viewer.getMode());
  const [status, setStatus] = useState<Readout>({ message: "Drag from the library or tap to place.", mode: "inspect", checks: [] });
  const actions = useRef<ReturnType<typeof attachTools> | undefined>(undefined);
  useLayoutEffect(() => {
    const a = attachTools(tools, scheme, data, setStatus);
    actions.current = a;
    const item = data.items.find(p => p.id === selected && p.loose);
    if (item) a.inspect(item);
    return () => { a.dispose(); actions.current = undefined; };
  }, [tools, selected, data, scheme]);
  const design = sized(draft.key, draft);
  const list = useMemo(() => schedule(data.items), [data]);
  const verdict = summarize(status.checks);
  const conflict = status.checks.find(h => h.verdict === "fail");
  function change(d: Design) {
    actions.current?.cancel();
    setDraft(d);
    current = sized(d.key, d) ?? sized(d.key)!;
  }
  function adjust(axis: keyof Size, n: number) {
    change({ ...draft, [axis]: n, ...(round(draft) && axis === "width" ? { depth: n } : {}) });
  }
  const arm = (d: Design) => actions.current?.armPiece(d, turn);
  return <MutinyThemeProvider className="furnish" colorScheme={scheme}>
    <style>{styles}</style>
    <Card>
      <CardHeader><CardTitle>Arrange the room</CardTitle>
        <CardDescription>{typical}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="f-row">
          <Button onClick={() => {
            actions.current?.cancel();
            const next = mode === "plan" ? "3d" : "plan";
            tools.viewer.setMode(next);
            setMode(next);
            void tools.viewer.frame(undefined, false);
          }}>{mode === "plan" ? "Perspective" : "Plan view"}</Button>
          <Button onClick={() => status.mode === "measure" ? actions.current?.cancel() : actions.current?.ruler()}>
            {status.mode === "measure" ? "Stop measuring" : "Measure"}</Button>
        </div>
        <div className="f-live" role="status" data-verdict={verdict}>
          {status.message}
          {status.checks.length > 0 && <div><Badge>{verdict}</Badge> {conflict ? conflict.name + " · " + conflict.reason : "Plan guidance"}</div>}
        </div>
        {status.mode === "place" && <Button onClick={() => actions.current?.cancel()}>Cancel placement</Button>}
        {status.checks.length > 0 && <details>
          <summary>Clearance checks</summary>
          <small>{guidance}. Modelled plan envelopes include full corners of round pieces. Saved travel covers the separate sliding study only.</small>
          {status.checks.map(h => <div key={h.name} className="f-finding" data-verdict={h.verdict}>
            <Badge>{h.verdict}</Badge> {h.name}<small>{h.reason}</small>
          </div>)}
        </details>}
        <Label htmlFor="f-library">Furniture library</Label>
        <NativeSelect id="f-library" value={draft.key} onChange={e => change(sized(e.target.value)!)}>
          {[...new Set(catalogue.map(d => d.group))].map(group =>
            <optgroup key={group} label={group}>{catalogue.filter(d => d.group === group).map(d =>
              <option key={d.key} value={d.key}>{d.label}</option>)}</optgroup>)}
        </NativeSelect>
        <div className="f-sample">
          {design ? <Sample design={design}/> : <small>Size needed</small>}
          <Button className="f-main" disabled={!design} onPointerDown={e => {
          if (design) actions.current?.dragIn(e.nativeEvent, design, turn);
        }} onClick={e => { if (!e.detail && design) arm(design); }}>
            Drag or tap · {draft.label}
          </Button>
        </div>
        <div className="f-row">
          <Button onClick={() => { rotation = (turn + 90) % 360; setTurn(rotation); actions.current?.cancel(); }}>
            Turn · {turn}°</Button>
          <Button onClick={() => window.print()}>Print schedule</Button>
        </div>
        <small>Modelled angle and dimensions in mm · {list.total} pieces in {schemeName}. Twist with two fingers to turn.</small>
        {draft.form === "tv" && <>
          <Button disabled={!design} onClick={() => design && actions.current?.tv(design)}>Place beside bookcase opening</Button>
          <small>Fixed study · assumed 1200 mm base and 38 mm stand-off. Mount and support not proven.</small>
        </>}
        <div className="f-fields">{(["width", "depth", "height"] as const).map(axis =>
          <Label key={axis}>{axis}
            <Input type="number" step="1" inputMode="numeric" disabled={axis === "depth" && round(draft)}
              value={Number.isFinite(draft[axis]) ? draft[axis] : ""}
              onChange={e => adjust(axis, e.currentTarget.valueAsNumber)} />
          </Label>)}</div>
        {!design && <div role="alert">Choose whole millimetres near the typical size.
          <Button onClick={() => change(sized(draft.key)!)}>Reset size</Button></div>}
        <small>{guidance}. Snap to a wall or an assumed 100 mm grid on a rug.</small>
      </CardContent>
    </Card>
    <PrintSchedule list={list} name={schemeName} />
  </MutinyThemeProvider>;
}
let root: Root | undefined;
export function mountFurniture(host: HTMLElement, tools: Tools, selected: string | null) {
  const mount = document.createElement("div");
  host.prepend(mount);
  root = createRoot(mount);
  root.render(<FurnitureCard tools={tools} selected={selected} scheme={panelScheme(host)} />);
}
export function unmountFurniture() { root?.unmount(); root = undefined; }
