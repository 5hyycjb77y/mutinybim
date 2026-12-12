import { type FormEvent, useId, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Alert, AlertDescription, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Label, MutinyThemeProvider } from "@permitzip/bim-ui";
import { formatTapeMm, loadTape, MM_PER_INCH, parseTapeMm, saveTape, tapeDifference, tapeExport, type TapeObservation } from "./tape";
import type { TapeMeasurement } from "./tape-measurements";
import { changeTape, type TapeHistory, type TapeChange } from "./tape-history";
import { tapeGuide, type TapeGroup } from "./tape-guide";
import { saveBlob } from "./store";

const touch = { minHeight: "44px", width: "100%", fontSize: "1rem" };
const grid = { display: "grid", minWidth: 0, gap: "0.5rem" };
function localTape() {
  try { return window.localStorage; } catch { return null; }
}

function TapeForm({ label, directionsId, onSave, initial, onCancel }: {
  label: string; directionsId: string; onSave: (mm: number) => void; initial?: number; onCancel?: () => void;
}) {
  const id = useId();
  const [value, setValue] = useState(initial === undefined ? "" : initial + " mm");
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const mm = parseTapeMm(value);
    if (mm === null) { setError("Use inches (53¼), feet and inches (4′ 5¼″), or millimetres (1353 mm)."); return; }
    onSave(mm);
    setValue("");
  }
  return <form onSubmit={submit} style={grid}>
    <Field>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="text" spellCheck={false} autoComplete="off" autoCapitalize="off" enterKeyHint="done" maxLength={80}
        aria-describedby={directionsId} placeholder="53 1/4, 4′ 5¼″, or 1353 mm" style={touch}
        value={value} onChange={event => { setValue(event.currentTarget.value); setError(""); }} />
    </Field>
    {error && <span role="alert">{error}</span>}
    <Button type="submit" style={touch}>{onCancel ? "Save correction" : "Save observation"}</Button>
    {onCancel && <Button type="button" variant="outline" style={touch} onClick={onCancel}>Cancel correction</Button>}
  </form>;
}

function TapeRow({ group, revision, onChange, lastAction }: {
  group: TapeGroup; revision: number; onChange: (change: TapeChange) => void; lastAction?: string;
}) {
  const { row, readings, spreadMm, retape } = group;
  const id = useId();
  // Keep an open draft with its record when a preceding reading is deleted. A fresh
  // editor key on target change prevents the draft being reused for another record.
  const [editing, setEditing] = useState<{ reading: TapeObservation; generation: number }>();
  return <Card>
    <CardHeader><CardTitle>{row.label}</CardTitle><CardDescription id={id}>{row.directions}</CardDescription></CardHeader>
    <CardContent>
      <p>{row.basis ?? "Current model"}: {row.modelMm === null ? "Not available in this model" : formatTapeMm(row.modelMm)}</p>
      <TapeForm label={"Tape reading: " + row.label} directionsId={id} onSave={mm => onChange({
        kind: "add", reading: { measurementId: row.id, observedAt: new Date().toISOString(), measuredMm: mm,
          modelMmAtCapture: row.modelMm, modelRevision: revision },
      })}/>
      {lastAction && <div style={grid}>
        <span role="status">{lastAction}</span>
        <Button type="button" variant="outline" style={touch} onClick={() => onChange({ kind: "undo" })}>Undo here</Button>
      </div>}
      {readings.length > 1 && <div>
        <strong>{readings.length} readings · Spread: {Number(spreadMm.toFixed(3))} mm</strong>
        {retape && <div><Badge variant="destructive">Re-tape: over ¼ in apart</Badge></div>}
      </div>}
      {readings.map((reading, index) => {
        const delta = tapeDifference(reading.measuredMm, row.modelMm);
        const name = "reading " + (index + 1) + ": " + row.label;
        return <div key={editing?.reading === reading ? "draft-" + editing.generation : index} style={grid}>
          <strong>Reading {index + 1}: {formatTapeMm(reading.measuredMm)}</strong>
          <small><time dateTime={reading.observedAt}>{new Date(reading.observedAt).toLocaleString()}</time> · Rev {reading.modelRevision}</small>
          {delta && <div>
            {delta.deltaMm === 0 ? "Matches model" : Number((Math.abs(delta.deltaMm) / MM_PER_INCH).toFixed(3)) + " in " + (delta.deltaMm > 0 ? "over" : "under") + " model"}
            {" "}{delta.flag && <Badge variant="destructive">Over ½ in difference</Badge>}
          </div>}
          {editing?.reading === reading ? <TapeForm label={"Correct " + name} directionsId={id} initial={reading.measuredMm}
            onSave={mm => { onChange({ kind: "edit", target: reading, mm }); setEditing(undefined); }}
            onCancel={() => setEditing(undefined)}/> :
            <div style={{ ...grid, gridTemplateColumns: "1fr 1fr" }}>
              <Button type="button" variant="outline" style={touch} aria-label={"Edit " + name}
                onClick={() => setEditing({ reading, generation: (editing?.generation ?? 0) + 1 })}>Edit</Button>
              <Button type="button" variant="outline" style={touch} aria-label={"Delete " + name}
                onClick={() => onChange({ kind: "delete", target: reading })}>Delete</Button>
            </div>}
        </div>;
      })}
    </CardContent>
  </Card>;
}

export function TapePanel({ modelId, revision, rows }: { modelId: string; revision: number; rows: readonly TapeMeasurement[] }) {
  const [history, setHistory] = useState<TapeHistory>(() => {
    const storage = localTape();
    return { observations: storage ? loadTape(modelId, storage) : [], undo: [] };
  });
  const [storageWarning, setStorageWarning] = useState(false);
  const { groups, next } = tapeGuide(rows, history.observations);
  const last = history.undo.at(-1);
  function change(action: TapeChange) {
    const updated = changeTape(history, action);
    if (updated === history) return;
    const storage = localTape();
    setStorageWarning(!storage || !saveTape(modelId, updated.observations, storage));
    setHistory(updated);
  }
  return <div style={grid}>
    <Card>
      <CardHeader><CardTitle>Tape</CardTitle><CardDescription>Save readings on this device without changing the model. Undo up to 50 changes while this tab is open.</CardDescription></CardHeader>
      <CardContent>
        {next && <div role="status">
          <strong>Tape this next: {next.row.label}</strong>
          <div>{next.doubtMm !== null ? "Largest difference from model: " + Number(next.doubtMm.toFixed(3)) + " mm."
            : next.retape ? "These readings disagree." : "No reading for this one yet."}</div>
        </div>}
        <Button type="button" variant="outline" style={touch} disabled={!last} onClick={() => change({ kind: "undo" })}>Undo last tape change</Button>
        <Button type="button" variant="outline" style={touch} disabled={!history.observations.length && !storageWarning} onClick={() => {
          const data = JSON.stringify(tapeExport(modelId, history.observations), null, 2);
          saveBlob(new Blob([data], { type: "application/json" }), "519-chester-tape-observations.json");
        }}>Export observations (JSON)</Button>
        {storageWarning && <Alert variant="destructive"><AlertDescription>Could not save on this device. Export your readings before leaving this tab.</AlertDescription></Alert>}
      </CardContent>
    </Card>
    {groups.map(group => <TapeRow key={group.row.id} group={group} revision={revision} onChange={change}
      lastAction={last?.measurementId === group.row.id ? { add: "Reading added.", edit: "Reading corrected.", delete: "Reading deleted." }[last.kind] : undefined}/>)}
  </div>;
}

let root: Root | undefined;
export function renderTape(host: HTMLElement, modelId: string, revision: number, rows: readonly TapeMeasurement[]) {
  if (!root) {
    const mount = document.createElement("div");
    host.replaceChildren(mount);
    root = createRoot(mount);
  }
  root.render(<MutinyThemeProvider className="tape-tab"><TapePanel key={modelId} modelId={modelId} revision={revision} rows={rows} /></MutinyThemeProvider>);
}

export function unmountTape() {
  root?.unmount();
  root = undefined;
}
