import { useId, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, MutinyThemeProvider } from "@permitzip/bim-ui";
import { panelScheme } from "./panel-scheme";
import { inch } from "./kitchen";
import { compareSavedKitchens, KITCHEN_COMPARE_PRICE_NOTE, KITCHEN_SLOTS, type KitchenComparison } from "./kitchen-compare";
import type { Saved } from "./store";

function Note({ result }: { result: KitchenComparison["wye"] }) {
  return <span data-compare-status={result.state}>
    <Badge variant={result.state === "clash" ? "destructive" : "outline"}>
      {result.state === "clash" ? "Check" : result.state === "unknown" ? "Not assessed" : "OK"}
    </Badge>{" "}{result.words}
  </span>;
}

export function KitchenCompareCard({ options, initialOpen = false, onOpen }: {
  options: Saved["options"]; initialOpen?: boolean; onOpen?: (open: boolean) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(initialOpen);
  const any = KITCHEN_SLOTS.some(slot => !!options[slot]);
  const rows = any && open ? compareSavedKitchens(options) : [];
  return <Card>
    <CardHeader>
      <CardTitle>Compare kitchen options</CardTitle>
      <CardDescription>{any ? "Compare the kitchen in each saved version. Your current design won't change."
        : "Save a version in Options to compare its kitchen here."}</CardDescription>
    </CardHeader>
    {any && <CardContent>
      <div><Button type="button" variant="outline" aria-expanded={open} aria-controls={id} onClick={() => {
        setOpen(!open);
        onOpen?.(!open);
      }}>{open ? "Hide comparison" : "Compare saved options"}</Button></div>
      <div id={id} hidden={!open}>
        {!!rows.length && <>
          <div className="kitchen-compare-grid">
            {rows.map(row => <Card key={row.slot} aria-label={`Option ${row.slot}`}>
              <CardHeader><h3>Option {row.slot}</h3><CardDescription>{row.note}</CardDescription></CardHeader>
              <CardContent>
                {row.thumbnail
                  ? <div role="img" aria-label={`Option ${row.slot} kitchen plan`} dangerouslySetInnerHTML={{ __html: row.thumbnail }} />
                  : <small>No kitchen plan in this option.</small>}
                <dl>
                  <dt>Cabinets (base and wall)</dt><dd>{row.cabinetCount ?? "Not recorded"}</dd>
                  <dt>Run lengths</dt><dd>{row.runs.length
                    ? <ul>{row.runs.map(run => <li key={run.id}>{run.name}: {inch(run.length)}</li>)}</ul> : "Not recorded"}</dd>
                  <dt>Sink base</dt><dd>{row.sinkBase ?? "Not recorded"}</dd>
                  <dt>Sink + 3 in</dt><dd><Note result={row.sinkWidth} /></dd>
                  <dt>Wye</dt><dd><Note result={row.wye} /></dd>
                  <dt>Dishwasher bay</dt><dd><Note result={row.dishwasher} /></dd>
                  <dt>Price</dt><dd>{row.rough ? <>{row.rough}{" "}<Badge variant="secondary">rough</Badge></> : "Not priced"}</dd>
                </dl>
              </CardContent>
            </Card>)}
          </div>
          <p><small>Checks use the saved model, not site measurements. Tape the room before ordering. {KITCHEN_COMPARE_PRICE_NOTE}</small></p>
        </>}
      </div>
    </CardContent>}
  </Card>;
}

let root: Root | undefined;
let open = false;
export function mountKitchenCompare(host: HTMLElement, panel: HTMLElement, options: Saved["options"]) {
  root = createRoot(host);
  panel.classList.toggle("kitchen-comparing", open && KITCHEN_SLOTS.some(slot => !!options[slot]));
  root.render(<MutinyThemeProvider className="kitchen-compare" colorScheme={panelScheme(panel)}>
    <KitchenCompareCard options={options} initialOpen={open} onOpen={value => {
      open = value;
      panel.classList.toggle("kitchen-comparing", value);
    }} />
  </MutinyThemeProvider>);
}

export function unmountKitchenCompare(panel: HTMLElement) {
  root?.unmount();
  root = undefined;
  panel.classList.remove("kitchen-comparing");
}
