// SPDX-License-Identifier: Apache-2.0
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, MutinyThemeProvider } from "@permitzip/bim-ui";
import type { ModelState } from "@permitzip/bim-kernel";
import type { AppliedTape } from "./applied-tape";
import { changeChecks, checkNames, type Results } from "./change-checks";
import type { CircuitMap } from "./circuits";
import { designChanges, groups, originalMap, type Change } from "./design-changes";
import { WorkSequence, type SequenceViewer } from "./sequence-card";
import { panelScheme } from "./panel-scheme";

interface Inputs {
  viewer?: SequenceViewer;
  base: ModelState; now: ModelState; map: CircuitMap; tape?: readonly AppliedTape[]; differentBase: boolean;
}
interface Review { rows: Change[]; before: Results; after: Results }
function review({ base, now, map, tape }: Inputs): Review {
  const baseline = originalMap(base);
  return {
    rows: designChanges(base, now, baseline, map, tape),
    before: changeChecks(base, baseline), after: changeChecks(now, map),
  };
}
const caution = "Compared against today’s house. Some differences may come from an older or unstamped file.";
const limits = "Planning only. Load uses the Circuits map, not furniture. Ceiling checks outlines and height limits. Clearances cover local clashes and declared zones, not movement.";

function perChange({ id }: Change, { before, after }: Review) {
  return checkNames.map(k => {
    const a = before[k], b = after[k];
    const named = id && (a.touched?.has(id) || b.touched?.has(id));
    const status = (r: typeof a) => named && id && r.touched?.has(id) ? "flagged here" : r.status;
    const x = status(a), y = status(b);
    return <small key={k}>{k}: {x === y ? y : x + " → " + y}</small>;
  });
}

/** Print a bounded summary, not an arbitrarily long list scaled into illegibility. */
function Paper({ report, warn }: { report: Review; warn: boolean }) {
  return <article className="changes-paper" aria-hidden="true">
    <h1>519 Chester · Changes</h1>
    <p>{warn ? caution : "Today’s house and initial circuit map → current design and map"}</p>
    <table><thead><tr><th>Check</th><th>Before</th><th>Now</th></tr></thead><tbody>
      {checkNames.map(k => <tr key={k}><th>{k}</th>{[report.before[k], report.after[k]].map((c, i) =>
        <td key={i}><strong>{c.status}</strong><br/>{c.detail}</td>)}</tr>)}
    </tbody></table>
    <h2>{report.rows.length} differences · first example in each group</h2>
    {groups.map(g => {
      const rows = report.rows.filter(r => r.group === g);
      const text = rows[0]?.text ?? "";
      return <p key={g}><strong>{g} ({rows.length})</strong> {text.length > 72 ? text.slice(0, 71) + "…" : text}</p>;
    })}
    <p>{limits} See Changes for the full list. Only applied readings with matching receipts count.</p>
  </article>;
}

function ChangesCard({ input }: { input: Inputs }) {
  let report: Review;
  try { report = review(input); }
  catch { return <Card><CardContent>Comparison unavailable. Check the design file and circuit map.</CardContent></Card>; }
  const warn = input.differentBase || input.base.modelId !== input.now.modelId;
  return <Card>
    <CardHeader>
      <CardTitle>Changes</CardTitle>
      <CardDescription>{warn ? caution : "Today’s house and initial circuit map compared with your design and current map."}</CardDescription>
    </CardHeader>
    <CardContent>
      <Button type="button" onClick={() => window.print()}>Print one-page summary</Button>
      <WorkSequence key={JSON.stringify([input.now.modelId, input.now.revision, report.rows])}
        rows={report.rows} base={input.base} now={input.now} viewer={input.viewer}/>
      <h3>Before → Now</h3>
      {checkNames.map(k => <div key={k} className="change-line">
        <strong>{k}</strong>
        <small>Before: {report.before[k].status} · {report.before[k].detail}</small>
        <span>Now: {report.after[k].status} · {report.after[k].detail}</span>
      </div>)}
      <small>{limits}</small>
      <h3>What changed ({report.rows.length})</h3>
      <small>Each row shows the combined design checks, not the effect of one edit alone. “Flagged here” means the check names this item.</small>
      {!report.rows.length && <p>No differences found in these categories.</p>}
      {groups.map(g => {
        const rows = report.rows.filter(r => r.group === g);
        return rows.length ? <details key={g} open={rows.length <= 4}>
          <summary>{g} ({rows.length})</summary>
          {rows.map((row, i) => <div key={i} className="change-line"><strong>{row.text}</strong>{perChange(row, report)}</div>)}
        </details> : null;
      })}
      <small>Only matching applied Tape receipts count. Entered readings and bookcase previews do not change the house.</small>
      {createPortal(<Paper report={report} warn={warn}/>, document.body)}
    </CardContent>
  </Card>;
}
let root: Root | undefined;
export function renderChanges(host: HTMLElement, input: Inputs) {
  if (!root) {
    const mount = host.ownerDocument.createElement("div");
    host.replaceChildren(mount);
    root = createRoot(mount);
  }
  root.render(<MutinyThemeProvider className="changes-card" colorScheme={panelScheme(host)}>
    <ChangesCard input={input}/>
  </MutinyThemeProvider>);
}
export function unmountChanges() {
  root?.unmount();
  root = undefined;
}
