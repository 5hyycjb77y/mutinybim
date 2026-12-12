import { useState } from "react";
import { targets } from "./schemes";
import { createRoot } from "react-dom/client";
import { Card, CardContent, CardHeader, CardTitle, Input, Label, MutinyThemeProvider } from "@permitzip/bim-ui";
import { LINE_NAME, WORDS, type Kind } from "./kitchen";
import { FILE_VIEW, MAX_FILE, parseShareFile, parseShareLink, tapeLabels, type SharedDesign } from "./share-format";
import { formatTapeMm } from "./tape";

const runNames = { N: "Sink wall", E: "Range wall", P: "Peninsula" };
const kitchenSource = { kit: "Design", twin: "Measured layout", reference: "Reference layout only" };
const inch = (n: number) => Number(n.toFixed(2)) + "″";

function Snapshot({ design }: { design: SharedDesign }) {
  const { rooms, pieces, selected, kitchen, bookcases: b, tape } = design;
  return <>
    {design.scheme && <Card>
      <CardHeader><CardTitle>{design.scheme.name}</CardTitle></CardHeader>
      <CardContent>
        <small>Modelled design choices. Checks and travel are not proven in a shared view.</small>
        <ol>{design.scheme.edits.map(edit =>
          <li key={edit.kind}>{targets[edit.kind]} · {edit.value}</li>)}</ol>
      </CardContent>
    </Card>}
    <Card>
      <CardHeader><CardTitle>Room choices</CardTitle></CardHeader>
      <CardContent>
        <svg viewBox="-12 -12 1024 1024" role="img" aria-label="Plan preview, not to scale">
          {rooms.map((r, i) => <polygon key={i} points={r.shape.join(" ")}
            fill={selected === i ? "var(--mutiny-accent-subtle)" : "var(--mutiny-subtle)"}><title>{r.name}</title></polygon>)}
          {design.walls.map((w, i) => <polyline key={i} points={w.join(" ")} stroke="var(--mutiny-text)" strokeWidth={5} />)}
          {pieces.map((p, i) => p.shape && <polygon key={i} points={p.shape.join(" ")} fill="var(--mutiny-muted)" fillOpacity=".5"
            stroke="var(--mutiny-text)" strokeWidth={1}><title>{p.name}</title></polygon>)}
          {rooms.map((room, i) => {
            const xs = room.shape.filter((_, j) => j % 2 === 0), ys = room.shape.filter((_, j) => j % 2 === 1);
            return <text key={i} x={(Math.min(...xs) + Math.max(...xs)) / 2} y={(Math.min(...ys) + Math.max(...ys)) / 2}
              fontSize={28} textAnchor="middle" stroke="var(--mutiny-panel)" strokeWidth={5} paintOrder="stroke" fill="var(--mutiny-text)">{i + 1}</text>;
          })}
        </svg>
        <small>Modelled layout. Custom names use numbers.</small>
        <ol>{rooms.map((r, i) => <li key={i}><strong>{r.name}{i === selected ? " · selected" : ""}</strong>
          {r.finishes.length > 0 && <div>{r.finishes.join(" · ")}</div>}</li>)}</ol>
        {pieces.length > 0 && <details><summary>{pieces.length} modelled pieces</summary>
          <ul>{pieces.map((p, i) => <li key={i}>{p.name}{p.finish && " · " + p.finish}{p.room !== null && " · room " + (p.room + 1)}</li>)}</ul>
        </details>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle>Kitchen</CardTitle></CardHeader>
      <CardContent>
        <p>Modelled · {kitchenSource[kitchen.source]} · {LINE_NAME[kitchen.line]}</p>
        {kitchen.runs.map((r, i) => <div key={i}><strong>{r.id === "P" && design.scheme?.edits[2].value === "Island" ? "Island" : runNames[r.id]}</strong>
          <div>{r.items.map(item => [inch(item.w), WORDS[item.kind as Kind], item.model].filter(Boolean).join(" ")).join(" · ")}</div>
        </div>)}
      </CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle>Separate bookcase preview</CardTitle></CardHeader>
      <CardContent>
        <div>Assumed · Opening {inch(b.openingWidth)} · depth {inch(b.depth)} · {b.books} lb/ft of books · {b.receptacle === "plug" ? "protruding plug" : "recessed receptacle"}</div>
        <div>TV wall {inch(b.frontWall)} · leaf at {b.tv}%<br />Book wall {inch(b.backWall)} · leaf at {b.book}%</div>
        <small>Separate previews, not verified travel or construction drawings.</small>
      </CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle>Tape observations</CardTitle></CardHeader>
      <CardContent>
        {!tape.length && "No readings."}
        {tape.map((row, i) => <div key={i}>
          <strong>{tapeLabels.get(row.measurementId)}</strong> · Measured {formatTapeMm(row.measuredMm)}
          <div><small>{row.observedAt} · modelled revision {row.modelRevision} · {row.modelMmAtCapture === null ? "No model reading" : "Modelled " + formatTapeMm(row.modelMmAtCapture)}</small></div>
          {row.note && <p>{row.note}</p>}
        </div>)}
      </CardContent>
    </Card>
  </>;
}

function Reader({ hash }: { hash: string }) {
  const fromFile = hash === FILE_VIEW;
  const [design, setDesign] = useState(() => {
    if (fromFile) return;
    try { return parseShareLink(hash); } catch { return; }
  });
  const [invalid, setInvalid] = useState(!fromFile && !design);
  const [busy, setBusy] = useState(false);
  return <main>
    <div role="banner">519 Chester · View only · Shared snapshot</div>
    {invalid && <p role="alert">This snapshot is incomplete, unsupported or too large. Ask for a fresh copy.</p>}
    {design ? <Snapshot design={design} /> : fromFile && <Card><CardContent>
      <Label htmlFor="snapshot-file">Open snapshot (.json)</Label>
      <Input id="snapshot-file" type="file" accept=".json,application/json" disabled={busy}
        onChange={async event => {
          const file = event.currentTarget.files?.[0];
          if (!file) return;
          event.currentTarget.value = "";
          setBusy(true);
          try {
            if (file.size > MAX_FILE) throw Error("Too large");
            setDesign(parseShareFile(await file.text()));
            setInvalid(false);
          } catch { setInvalid(true); } finally { setBusy(false); }
        }} />
    </CardContent></Card>}
  </main>;
}

export function openSharedView(hash: string) {
  const host = document.createElement("div");
  document.body.replaceChildren(host);
  createRoot(host).render(<MutinyThemeProvider className="design-share share-reader" colorScheme="system"><Reader hash={hash} /></MutinyThemeProvider>);
}
