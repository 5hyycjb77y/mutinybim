import { type FormEvent, useId, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Alert, AlertDescription, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Label, MutinyThemeProvider } from "@permitzip/bim-ui";
import { formatTapeMm, loadTape, MM_PER_INCH, parseTapeMm, saveTape, tapeDifference, tapeExport, type TapeObservation } from "./tape";
import type { TapeMeasurement } from "./tape-measurements";
import { saveBlob } from "./store";

const touch = { minHeight: "44px", width: "100%", fontSize: "1rem" };
const grid = { display: "grid", minWidth: 0, gap: "0.5rem" };
function localTape() {
  try { return window.localStorage; } catch { return null; }
}

function TapeRow({ row, latest, onSave }: { row: TapeMeasurement; latest?: TapeObservation; onSave: (mm: number) => void }) {
  const id = useId();
  const [value, setValue] = useState("");
  const [status, setStatus] = useState("");
  const delta = latest && tapeDifference(latest.measuredMm, row.modelMm);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const mm = parseTapeMm(value);
    if (mm === null) { setStatus("Use inches (53¼), feet and inches (4′ 5¼″), or millimetres (1353 mm)."); return; }
    onSave(mm);
    setValue("");
    setStatus("Observation recorded.");
  }
  return <Card>
    <CardHeader><CardTitle>{row.label}</CardTitle><CardDescription id={id + "-directions"}>{row.directions}</CardDescription></CardHeader>
    <CardContent>
      <div style={grid}>
        <p>{row.basis ?? "Current model"}: {row.modelMm === null ? "Not available in this model" : formatTapeMm(row.modelMm)}</p>
        <form onSubmit={submit} style={grid}>
          <Field>
            <Label htmlFor={id}>Tape reading: {row.label}</Label>
            <Input id={id} type="text" spellCheck={false} autoComplete="off" autoCapitalize="off" enterKeyHint="done" maxLength={80}
              aria-describedby={id + "-directions"} placeholder="53 1/4, 4′ 5¼″, or 1353 mm" style={touch}
              value={value} onChange={event => { setValue(event.currentTarget.value); setStatus(""); }} />
          </Field>
          <Button type="submit" style={touch}>Save observation</Button>
        </form>
        <span role="status">{status}</span>
        {latest && <div>
          <p>Last reading: {formatTapeMm(latest.measuredMm)}. <time dateTime={latest.observedAt}>{new Date(latest.observedAt).toLocaleDateString()}</time></p>
          {delta && <p>
            {delta.deltaMm === 0 ? "Matches model" : `${Number((Math.abs(delta.deltaMm) / MM_PER_INCH).toFixed(3))} in ${delta.deltaMm > 0 ? "over" : "under"} model`}
            {" "}{delta.flag && <Badge variant="destructive">Over ½ in difference</Badge>}
          </p>}
        </div>}
      </div>
    </CardContent>
  </Card>;
}

export function TapePanel({ modelId, revision, rows }: { modelId: string; revision: number; rows: readonly TapeMeasurement[] }) {
  const [observations, setObservations] = useState<TapeObservation[]>(() => {
    const storage = localTape();
    return storage ? loadTape(modelId, storage) : [];
  });
  const saved = useRef(observations);
  const [storageWarning, setStorageWarning] = useState(false);
  const latest = new Map(observations.map(row => [row.measurementId, row]));
  return <div style={grid}>
    <Card>
      <CardHeader><CardTitle>Tape</CardTitle><CardDescription>Save dated field readings on this device. Export them for the twin later. This tab does not change the model.</CardDescription></CardHeader>
      <CardContent>
        <Button type="button" variant="outline" style={touch} disabled={observations.length === 0} onClick={() => {
          const data = JSON.stringify(tapeExport(modelId, saved.current), null, 2);
          saveBlob(new Blob([data], { type: "application/json" }), "519-chester-tape-observations.json");
        }}>Export observations (JSON)</Button>
        {storageWarning && <Alert variant="destructive"><AlertDescription>Could not save on this device. Export your readings before leaving this tab.</AlertDescription></Alert>}
      </CardContent>
    </Card>
    {rows.map(row => <TapeRow key={row.id} row={row} latest={latest.get(row.id)} onSave={mm => {
      const next = [...saved.current, { measurementId: row.id, observedAt: new Date().toISOString(), measuredMm: mm, modelMmAtCapture: row.modelMm, modelRevision: revision }];
      saved.current = next;
      const storage = localTape();
      setStorageWarning(!storage || !saveTape(modelId, next, storage));
      setObservations(next);
    }}/>)}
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
