// SPDX-License-Identifier: Apache-2.0
import { useId, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ModelState } from "@permitzip/bim-kernel";
import { convert } from "@permitzip/bim-units";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Label, MutinyThemeProvider, NativeSelect } from "@permitzip/bim-ui";
import { assumed, estimateHeatLoss, fromDisplay, inputKeys, invalidInput, labels, toDisplay, unit, type HeatRoom, type InputKey, type Inputs } from "./heat-loss";
import { comparePump } from "./heat-rating";

const number = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const power = (watts: number, imperial: boolean) => {
  const w = number(watts) + " W", b = number(convert(watts, "W", "Btu/h")) + " BTU/h";
  return imperial ? b + " · " + w : w + " · " + b;
};
const area = (m: number, imperial: boolean) => imperial ? number(convert(m, "m2", "ft2")) + " ft²" : number(m) + " m²";

function Room({ room, imperial }: { room: HeatRoom; imperial: boolean }) {
  const { largest, volume, groups } = room;
  return <details>
    <summary><strong>{room.name}</strong><br />{power(room.watts, imperial)}
      <br /><small>{largest ? labels[largest.kind] + " " + largest.id + " leads · " + power(largest.watts, imperial)
        : "No exposed wall or window loss"}</small>
    </summary>
    <p>{imperial ? number(convert(volume, "m3", "ft3")) + " ft³" : number(volume) + " m³"} · height from {room.heightBasis.replaceAll("_", " ")}</p>
    {!room.perimeter && <p>Interior room: air changes only.</p>}
    {(["wall", "window", "door", "ceiling", "air"] as const).map(k => <div key={k}>
      {k === "air" ? "Infiltration" : labels[k]}: {power(groups[k], imperial)}</div>)}
    {room.pieces.map((piece, i) => <p key={i}>
      {labels[piece.kind]} {piece.kind !== "ceiling" && piece.id} · {area(piece.area, imperial)}
      <br />{power(piece.watts, imperial)}</p>)}
  </details>;
}

// Only explicit numerical assumptions, never room, site, model or pump data.
function read(key: string): Partial<Inputs> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    const edits: Partial<Inputs> = {};
    for (const k of inputKeys) if (Number.isFinite(saved[k])) edits[k] = saved[k];
    if (!invalidInput({ ...assumed, ...edits })) return edits;
  } catch { /* Local preferences unavailable; show the assumed labels. */ }
  return {};
}

export function HeatLossTab({ model }: { model: ModelState }) {
  const key = "chester:heat:v1:" + model.modelId;
  const id = useId();
  const [imperial, setImperial] = useState(false);
  const [edits, setEdits] = useState(() => read(key));
  const [draft, setDraft] = useState<Partial<Record<InputKey, string>>>({});
  const [notice, setNotice] = useState("");
  const input = useMemo(() => ({ ...assumed, ...edits }), [edits]);
  const report = useMemo(() => estimateHeatLoss(model, input), [model, input]);
  const pump = comparePump(model, input, report.totalW);
  const show = (k: InputKey) => String(Number(toDisplay(k, input[k], imperial).toPrecision(8)));
  const save = (next: Partial<Inputs>) => {
    setEdits(next);
    if (invalidInput({ ...assumed, ...next })) {
      setNotice("Not saved. Last valid inputs will return on reopening.");
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setNotice("Saved on this device.");
    } catch { setNotice("Storage unavailable. Changes apply only until you leave this tab."); }
  };
  return <Card>
    <CardHeader>
      <CardTitle>Heat loss</CardTitle>
      <CardDescription>Planning estimate only. Not equipment sizing or a code check. Enter your design temperatures below. No climate lookup.</CardDescription>
    </CardHeader>
    <CardContent>
      <Field><Label htmlFor={id}>Units</Label>
        <NativeSelect id={id} value={imperial ? "ip" : "si"} disabled={!!invalidInput(input)}
          onChange={e => { setDraft({}); setImperial(e.currentTarget.value === "ip"); }}>
          <option value="si">Metric</option><option value="ip">Imperial</option>
        </NativeSelect>
      </Field>
      <div role="status">
        <strong>{report.totalW === null ? "Whole-house estimate unavailable" : "Whole house: " + power(report.totalW, imperial)}</strong>
        <p>Model revision {model.revision} · {report.rooms.length} rooms estimated</p>
        {report.totalW === null && report.rooms.length > 0 && <p>Partial sum only: {power(report.subtotalW, imperial)}</p>}
        {report.gaps.length > 0 && <ul>{report.gaps.map((gap, i) => <li key={i}>{gap}</li>)}</ul>}
        {"reason" in pump ? <p>Heat pump comparison unavailable. {pump.reason}</p>
          : <p>{pump.mark} rated heat: {power(pump.watts, imperial)} ({pump.source}).<br />
            Output minus estimate: {power(pump.differenceW, imperial)}</p>}
      </div>
      <details>
        <summary>Assumptions · {inputKeys.filter(k => edits[k] === undefined).length} assumed</summary>
        <small>Enter a value to replace a placeholder. Valid edits are kept here, not written to the twin.</small>
        {inputKeys.map(k => <Field key={k}>
          <Label htmlFor={id + k}>{labels[k]} ({unit(k, imperial)}) · {edits[k] === undefined ? "assumed" : "entered"}</Label>
          <Input id={id + k} type="number" step="any" value={draft[k] ?? show(k)}
            onChange={e => {
              const { value, valueAsNumber } = e.currentTarget;
              setDraft({ ...draft, [k]: value });
              save({ ...edits, [k]: fromDisplay(k, valueAsNumber, imperial) });
            }} />
        </Field>)}
        <Button type="button" onClick={() => { setDraft({}); save({}); }}>Restore assumptions</Button>
        <p role="status">{notice}</p>
      </details>
      <small>All modeled rooms assumed heated. Only perimeter rooms lose heat through an outside ceiling.
        Interior rooms count infiltration only. No floors, bridges, ventilation systems or heat gains.</small>
      <details>
        <summary>How this was estimated</summary>
        Exterior areas from modeled room boundaries, less hosted windows and doors. Each area × temperature difference ÷ resistance.
        Air loss = room volume × air changes per hour × air heat capacity × temperature difference ÷ 3,600 in SI units.
        Adjacent rooms share a setpoint. Check the modeled room coverage and exposed surfaces before relying on totals.
      </details>
      {report.rooms.length > 0 && <><h3>Biggest losers</h3>
        <small>Highest room losses first. The leading wall or window is shown for each. Open a room for the full split.</small></>}
      {report.rooms.map(room => <Room key={room.id} room={room} imperial={imperial} />)}
    </CardContent>
  </Card>;
}

let root: Root | undefined;
export function mountHeatLoss(host: HTMLElement, model: ModelState) {
  if (!root) {
    host.replaceChildren();
    root = createRoot(host);
  }
  root.render(<MutinyThemeProvider className="heat-loss"><HeatLossTab key={model.modelId} model={model} /></MutinyThemeProvider>);
}
export function unmountHeatLoss() {
  root?.unmount();
  root = undefined;
}
