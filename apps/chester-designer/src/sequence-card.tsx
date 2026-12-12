// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState } from "react";
import type { ModelState } from "@permitzip/bim-kernel";
import type { ModelViewer3D } from "@permitzip/bim-viewer-3d";
import { Button, Input, Label } from "@permitzip/bim-ui";
import type { Change } from "./design-changes";
import { draftSteps, liveIds, schedule, type Step } from "./sequence";

export type SequenceViewer = Pick<ModelViewer3D, "setGroupSelection" | "frameElements">;
interface Props {
  base: ModelState;
  now: ModelState;
  rows: Change[];
  viewer?: SequenceViewer;
}

function chart(plan: (Step & { start: number; end: number })[]) {
  const span = Math.max(...plan.map(s => s.end));
  return <figure>
      <figcaption>Day 1 to {span} · placeholder</figcaption>
      <svg role="img" aria-label="Work by day, numbered below" width="100%" viewBox={"0 0 200 " + (plan.length * 18)}>
        {plan.map((s, i) => <g key={s.id} transform={"translate(0 " + (i * 18) + ")"}>
          <title>{s.title}: days {s.start + 1} to {s.end}</title>
          <text x={0} y={13}>{i + 1}</text>
          <rect x={20} y={4} width={180} height={10}/>
          <rect data-step={s.id} x={20 + 180 * s.start / span} y={4} width={180 * s.days / span} height={10}/>
        </g>)}
      </svg>
  </figure>;
}

/** Embedded inside Changes. No pricing, edits to the model, or stored dates. */
export function WorkSequence({ rows, base, now, viewer }: Props) {
  const [durations, setDurations] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const request = useRef(0);
  const active = useRef(false);
  function clear() {
    request.current++;
    if (active.current) viewer?.setGroupSelection(null);
    active.current = false;
  }
  useEffect(() => clear, [viewer]);
  async function show(rows: Change[]) {
    clear();
    const ids = liveIds(rows, now);
    if (!viewer || !ids.length) return;
    const ticket = request.current;
    setNotice("Finding pieces…");
    try {
      const framed = await viewer.frameElements(ids, false);
      if (ticket !== request.current) return;
      if (!framed) { setNotice("No visible bodies for this view. Check the roof setting."); return; }
      active.current = true;
      viewer.setGroupSelection(new Set(ids));
      setNotice("Highlighting available 3D bodies only. Hidden pieces stay hidden.");
    } catch {
      if (ticket !== request.current) return;
      clear();
      setNotice("3D view unavailable.");
    }
  }

  if (!rows.length) return null;
  const steps = schedule(draftSteps(rows, base, now)).map(step => ({
    ...step, days: Number(durations[step.id] ?? step.days),
  }));
  const invalid = (step: Step) => !Number.isInteger(step.days) || step.days < 1 || step.days > 365;
  const plan = steps.some(invalid) ? null : schedule(steps);
  const number = (id: string) => steps.findIndex(s => s.id === id) + 1;
  return <details className="work-sequence" onToggle={e => {
    if (!e.currentTarget.open) { clear(); setNotice(""); }
  }}>
    <summary>Draft work sequence</summary>
    <small>Discussion only, not a construction schedule or sign-off. Confirm scope, order and inspections with the trades.
      Wall, ceiling and kitchen changes prompt all three rough-in checks.</small>
    {plan ? chart(plan) : <p role="alert">Use 1–365 whole days for each step to see the chart.</p>}
    <small>Adjust placeholder days here. Leaving Changes or changing the design resets this draft.</small>
    <p role="status">{notice}</p>
    {steps.map((step, i) => {
      const ids = liveIds(step.changes, now);
      const timing = plan?.[i];
      const label = step.title + " · placeholder days";
      return <div key={step.id} className="sequence-row">
        <Button type="button" disabled={!viewer || !ids.length} onClick={() => void show(step.changes)}>
          {i + 1}. {step.title}{ids.length ? " · Show in 3D" : " · No live IDs"}
        </Button>
        <div>{step.trade} · {step.after.length ? "After " + step.after.map(number).join(", ") : "Start"}</div>
        {timing && <small>{timing.days === 1 ? "Day " + timing.end : "Days " + (timing.start + 1) + "–" + timing.end}</small>}
        <Label>Placeholder days
          <Input type="number" aria-label={label} min={1} max={365} step={1}
            value={durations[step.id] ?? "1"}
            aria-invalid={invalid(step)}
            onChange={e => setDurations({ ...durations, [step.id]: e.currentTarget.value })}/>
        </Label>
        {invalid(step) && <small>Enter 1–365 whole days.</small>}
        <details>
          <summary>Related changes ({step.changes.length})</summary>
          {step.changes.map((row, j) => liveIds([row], now).length && viewer
            ? <Button key={j} type="button" variant="outline" onClick={() => void show([row])}>{row.text} · 3D</Button>
            : <small key={j}>{row.text} · {!row.id ? "No linked element" : !now.elements[row.id] ? "Removed or missing" : "No 3D view"}</small>)}
        </details>
      </div>;
    })}
  </details>;
}
