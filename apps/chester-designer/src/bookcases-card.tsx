import type { BookcaseChoice } from "./share-format";
import { useEffect, useId, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Label, MutinyThemeProvider, NativeSelect } from "@permitzip/bim-ui";
import { panelScheme } from "./panel-scheme";
import { bookcasePreview, DEFAULT_CARD_INPUTS, storedTravelStatus, type CardInputs, type LeafKey, type Receptacle } from "./bookcases-card-model";

const labels: Record<keyof CardInputs, string> = {
  openingWidth: "Opening width (in)",
  frontWall: "TV-side wall, jamb to corner (in)",
  backWall: "Book-side wall, jamb to corner (in)",
  depth: "Leaf depth (in)",
  books: "Books per shelf foot (lb/ft)",
};
const names: Record<LeafKey, string> = { tv: "TV leaf", book: "Book leaf" };
const format = (n: number) => Number(n.toFixed(2));
const estimateLabel = "Design estimate, not engineered";
const numberColor = "var(--mutiny-text)";
const lineColor = "var(--mutiny-muted)";
const fillColor = "var(--mutiny-panel)";
const accentColor = "var(--mutiny-focus-ring)";

// Retain the designer's preview only in this session across panel switches.
// Reports and derived travel results are never part of a shared design.
let choice: BookcaseChoice = { ...DEFAULT_CARD_INPUTS, tv: 0, book: 0, receptacle: "recessed" };
export function shareBookcases(): BookcaseChoice { return { ...choice }; }

export function BookcasesCard({ retain = false }: { retain?: boolean } = {}) {
  const id = useId();
  const [input, setInput] = useState<CardInputs>(() => {
    const { openingWidth, frontWall, backWall, depth, books } = retain ? choice : DEFAULT_CARD_INPUTS;
    return { openingWidth, frontWall, backWall, depth, books };
  });
  const [slide, setSlide] = useState<Record<LeafKey, number>>(retain ? { tv: choice.tv, book: choice.book } : { tv: 0, book: 0 });
  const [receptacle, setReceptacle] = useState<Receptacle>(retain ? choice.receptacle : "recessed");
  useEffect(() => {
    if (retain) choice = { ...input, ...slide, receptacle };
  }, [retain, input, slide, receptacle]);
  const [report, setReport] = useState<unknown>();
  const [uploadError, setUploadError] = useState(false);
  const fileRead = useRef(0);
  const preview = bookcasePreview(input);

  return <Card>
    <CardHeader>
      <CardTitle>Sliding bookcases</CardTitle>
      <CardDescription>{estimateLabel}. Explore one leaf at a time with the other parked. This preview does not edit the model.</CardDescription>
    </CardHeader>
    <CardContent>
      <div style={{ display: "grid", gap: "0.5rem", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 10rem), 1fr))" }}>
        {(Object.keys(labels) as (keyof CardInputs)[]).map(key => <Field key={key}>
          <Label htmlFor={id + key}>{labels[key]}</Label>
          <Input id={id + key} type="number" min={key === "books" ? 0 : 0.25} step="any"
            value={Number.isFinite(input[key]) ? input[key] : ""}
            onChange={event => setInput({ ...input, [key]: event.currentTarget.valueAsNumber })} />
        </Field>)}
      </div>
      <Field>
        <Label htmlFor={id + "socket"}>Receptacle</Label>
        <NativeSelect id={id + "socket"} value={receptacle}
          onChange={event => setReceptacle(event.currentTarget.value === "plug" ? "plug" : "recessed")}>
          <option value="recessed">Recessed</option>
          <option value="plug">Plain with plug</option>
        </NativeSelect>
        <small>{receptacle === "recessed"
          ? "A recessed plug can sit behind the wall face, out of the leaf's path."
          : "A projecting plug can enter the leaf's path. Check the modeled variant and verify the real installation."}</small>
      </Field>
      <Field>
        <Label htmlFor={id + "proof"}>Load saved travel report (optional)</Label>
        <Input id={id + "proof"} type="file" accept=".json,application/json" onChange={async event => {
          const file = event.currentTarget.files?.[0], ticket = ++fileRead.current;
          setReport(undefined);
          setUploadError(false);
          if (!file) return;
          try {
            if (file.size > 10_000_000) throw new Error("Report is too large.");
            const parsed: unknown = JSON.parse(await file.text());
            if (ticket === fileRead.current) setReport(parsed);
          } catch {
            if (ticket === fileRead.current) setUploadError(true);
          }
        }} />
        <small>Read only in this tab. Checks cover the saved model slice and full stroke, not this plan preview or the current house.</small>
        {uploadError && <small role="status">Could not read the report. Travel is not proven.</small>}
      </Field>
      {!preview ? <p role="status">No estimate: enter valid dimensions with enough wall for both leaves and the TV mount.</p>
        : (["tv", "book"] as const).map(leaf => {
          const l = preview.layout, travel = slide[leaf] / 100;
          const parked = leaf === "tv" ? l.tvParked : l.bookParked, closed = leaf === "tv" ? l.tvClosed : l.bookClosed;
          const tv = leaf === "tv" ? parked + (closed - parked) * travel : l.tvParked;
          const book = leaf === "book" ? parked + (closed - parked) * travel : l.bookParked;
          const left = -input.openingWidth / 2 - input.frontWall - 3, right = input.openingWidth / 2 + input.backWall + 3;
          const state = storedTravelStatus(report, input, leaf, receptacle);
          const est = preview[leaf];
          const body = (x: number, w: number, active: boolean) => <rect x={x - w / 2} y="6" width={w} height={input.depth}
            stroke={active ? accentColor : lineColor} fill={fillColor} strokeWidth="1.25" />;
          return <section key={leaf} aria-label={names[leaf]}>
            <h3>{names[leaf]}</h3>
            <Label htmlFor={id + leaf}>Travel: {format(Math.abs(closed - parked) * travel)} in of {format(Math.abs(closed - parked))} in</Label>
            <Input id={id + leaf} type="range" min="0" max="100" step="1" value={slide[leaf]}
              aria-valuetext={slide[leaf] === 0 ? "Parked" : slide[leaf] === 100 ? "Closed" : slide[leaf] + "% of travel"}
              onChange={event => setSlide({ ...slide, [leaf]: event.currentTarget.valueAsNumber })}
              style={{ accentColor }} />
            <svg role="img" aria-label={names[leaf] + " in plan, the other leaf is parked"} viewBox={`${left} -3 ${right - left} ${input.depth + 23}`}
              width="100%" height="85" stroke={lineColor}>
              <title>{names[leaf]} in plan</title>
              <path d={`M ${left} 2 H ${-input.openingWidth / 2} M ${input.openingWidth / 2} 2 H ${right}`} strokeWidth="2"/>
              {body(tv, l.tvLeaf.width, leaf === "tv")}
              {body(book, l.bookLeaf.width, leaf === "book")}
              <text x="0" textAnchor="middle" y={input.depth + 15} stroke="none" fill={numberColor} fontSize="5">Opening</text>
            </svg>
            <p role="status"><Badge>Stored full-stroke result: {state === "clear" ? "Clear" : state === "blocked" ? "Blocked" : "Not proven"}</Badge></p>
            <p>{format(est.spec.width)} × {format(est.spec.depth)} × {format(est.spec.height)} in;
              {" "}{format(est.emptyLb)} lb empty / {format(est.fullLb)} lb loaded.
              {" "}Average {format(est.averageWheelLb)} lb per wheel; not a peak or rating.
              {" "}Top track: {format(est.trackReactionLb)} lb is only the force at the moment the rear wheels lift, not a design load. A full pull, a grab at the cap or a shake can put well over that on the track (roughly 1.75× or more). Never stand a leaf on its rail without the top track captured: an unrestrained leaf tips under a modest pull at the top shelf.</p>
            <small>{estimateLabel}. Verify clearances and have the track, wheels and supporting structure reviewed before building.</small>
          </section>;
        })}
    </CardContent>
  </Card>;
}

let root: Root | undefined;
export function renderBookcases(host: HTMLElement) {
  if (!root) {
    const mount = host.ownerDocument.createElement("div");
    host.replaceChildren(mount);
    root = createRoot(mount);
  }
  root.render(<MutinyThemeProvider className="bookcases-card" colorScheme={panelScheme(host)}><BookcasesCard retain /></MutinyThemeProvider>);
}
export function unmountBookcases() {
  root?.unmount();
  root = undefined;
}
