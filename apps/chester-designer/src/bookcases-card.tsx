import type { BookcaseChoice } from "./share-format";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Label, MutinyThemeProvider, NativeSelect } from "@permitzip/bim-ui";
import { BookcaseOptionsPanel } from "./bookcase-options-panel";
import { BookcaseCutList } from "./bookcase-cut-list";
import { readSlide, sampleSlide } from "./bookcase-playback";
import { mountLeafStudy, type BookcaseStage } from "./bookcase-stage";
import { panelScheme } from "./panel-scheme";
import { bookcasePreview, DEFAULT_CARD_INPUTS, type CardInputs, type LeafKey, type Receptacle } from "./bookcases-card-model";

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

// Session-only study for the Pieces tab. Never insert the raw receipt in Share or a saved model.
let localReport: unknown;
export function openingStudy() {
  const { tv: _tv, book: _book, receptacle, ...input } = choice;
  return { input, report: localReport, receptacle };
}

const results = { clear: "Clear", blocked: "Blocked", "not-proven": "Not proven" };
type Position = { leaf: LeafKey; pct: number };

export function BookcasesCard({ retain = false, stage, initialVersion }: { retain?: boolean; stage?: BookcaseStage; initialVersion?: "v3a" | "v3b" } = {}) {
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
  const [report, setReport] = useState<unknown>(() => retain ? localReport : undefined);
  useEffect(() => { if (retain) localReport = report; }, [retain, report]);
  const [uploadError, setUploadError] = useState(false);
  const fileRead = useRef(0);
  const preview = useMemo(() => bookcasePreview(input), [input]);
  const slides = useMemo(() => ({
    tv: readSlide(report, input, "tv", receptacle),
    book: readSlide(report, input, "book", receptacle),
  }), [report, input, receptacle]);
  // Playback is ephemeral. Neither the loaded evidence nor its animation writes to the house.
  const [pose, setPose] = useState<Position>();
  const [play, setPlay] = useState<Position>();
  const study = useRef<ReturnType<typeof mountLeafStudy> | undefined>(undefined);
  const showing = !!pose && !!slides[pose.leaf];

  function stop() { setPlay(undefined); setPose(undefined); }
  useEffect(() => {
    if (!play) return;
    let start: number | undefined;
    const tick = (time: number) => {
      start ??= time;
      const pct = Math.min(100, play.pct + (time - start) / 30);
      setPose({ leaf: play.leaf, pct });
      if (pct < 100) handle = requestAnimationFrame(tick);
      else setPlay(undefined);
    };
    let handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [play]);

  useEffect(() => {
    if (!stage || !preview || !showing) return;
    study.current = mountLeafStudy(stage, preview.layout);
    return () => { study.current?.dispose(); study.current = undefined; };
  }, [stage, preview, showing]);
  useEffect(() => {
    if (pose) study.current?.pose(pose.leaf, sampleSlide(slides[pose.leaf], pose.pct / 100).dyMm);
  }, [pose, slides, stage, preview]);

  return <Card>
    <CardHeader>
      <CardTitle>Sliding bookcases</CardTitle>
      <CardDescription>{estimateLabel}. Compare layouts without editing the model. Share keeps the separate A2 study and the whole-house scheme choice. Comparison buttons here leave both unchanged.</CardDescription>
    </CardHeader>
    <CardContent>
      <BookcaseOptionsPanel key={initialVersion} initialVersion={initialVersion} renderCutList={option => <BookcaseCutList option={option} />} />
      <h3>Separate A2 study · editable</h3>
      <small>These controls and saved playback use A2 only. Explore one leaf with the other parked.</small>
      <div style={{ display: "grid", gap: "0.5rem", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 10rem), 1fr))" }}>
        {(Object.keys(labels) as (keyof CardInputs)[]).map(key => <Field key={key}>
          <Label htmlFor={id + key}>{labels[key]}</Label>
          <Input id={id + key} type="number" min={key === "books" ? 0 : 0.25} step="any"
            value={Number.isFinite(input[key]) ? input[key] : ""}
            onChange={event => { stop(); setInput({ ...input, [key]: event.currentTarget.valueAsNumber }); }} />
        </Field>)}
      </div>
      <Field>
        <Label htmlFor={id + "socket"}>Receptacle</Label>
        <NativeSelect id={id + "socket"} value={receptacle}
          onChange={event => { stop(); setReceptacle(event.currentTarget.value === "plug" ? "plug" : "recessed"); }}>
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
          stop();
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
        <small>{stage ? "Play or scrub a matching A2 report to preview one leaf in 3D at the current opening." : "Plan only: 3D opening or floor unavailable."} Gaps and uncertain edges in rounded reports are not proven.</small>
        {report !== undefined && (!slides.tv || !slides.book) && <small role="status">Play needs a matching saved stroke for each leaf. Check the dimensions and receptacle.</small>}
        {uploadError && <small role="status">Could not read the report. Travel is not proven.</small>}
      </Field>
      {!preview ? <p role="status">No estimate: enter valid dimensions with enough wall for both leaves and the TV mount.</p>
        : (["tv", "book"] as const).map(leaf => {
          const pct = pose?.leaf === leaf ? pose.pct : slide[leaf];
          const l = preview.layout, travel = pct / 100;
          const playing = play?.leaf === leaf;
          const parked = leaf === "tv" ? l.tvParked : l.bookParked, closed = leaf === "tv" ? l.tvClosed : l.bookClosed;
          const tv = leaf === "tv" ? parked + (closed - parked) * travel : l.tvParked;
          const book = leaf === "book" ? parked + (closed - parked) * travel : l.bookParked;
          const left = -input.openingWidth / 2 - input.frontWall - 3, right = input.openingWidth / 2 + input.backWall + 3;
          const saved = slides[leaf], sample = sampleSlide(saved, travel);
          const est = preview[leaf];
          const body = (x: number, w: number, active: boolean) => <rect x={x - w / 2} y="6" width={w} height={input.depth}
            stroke={active ? accentColor : lineColor} fill={fillColor} strokeWidth="1.25" />;
          return <section key={leaf} aria-label={names[leaf]}>
            <h3>{names[leaf]}</h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
              <Button type="button" disabled={!saved} onClick={() => {
                if (playing) { setPlay(undefined); return; }
                const start = { leaf, pct: pct === 100 ? 0 : pct };
                setPose(start);
                setPlay(start);
              }}>{playing ? "Pause" : "Play"} {names[leaf]}</Button>
              <span>Saved at this position: {results[sample.status]}</span>
            </div>
            <Label htmlFor={id + leaf}>Travel: {format(Math.abs(closed - parked) * travel)} in of {format(Math.abs(closed - parked))} in</Label>
            <Input id={id + leaf} type="range" min="0" max="100" step="any" value={pct}
              aria-valuetext={pct === 0 ? "Parked" : pct === 100 ? "Closed" : format(pct) + "% of travel"}
              onChange={event => {
                const value = event.currentTarget.valueAsNumber;
                setPlay(undefined);
                setPose(saved ? { leaf, pct: value } : undefined);
                setSlide({ ...slide, [leaf]: value });
              }}
              style={{ accentColor }} />
            <svg role="img" aria-label={names[leaf] + " in plan, the other leaf is parked"} viewBox={`${left} -3 ${right - left} ${input.depth + 23}`}
              width="100%" height="85" stroke={lineColor}>
              <title>{names[leaf]} in plan</title>
              <path d={`M ${left} 2 H ${-input.openingWidth / 2} M ${input.openingWidth / 2} 2 H ${right}`} strokeWidth="2"/>
              {body(tv, l.tvLeaf.width, leaf === "tv")}
              {body(book, l.bookLeaf.width, leaf === "book")}
              <text x="0" textAnchor="middle" y={input.depth + 15} stroke="none" fill={numberColor} fontSize="5">Opening</text>
            </svg>
            <p role="status"><Badge>Stored full-stroke result: {results[saved?.state ?? "not-proven"]}</Badge></p>
            <p>{format(est.spec.width)} × {format(est.spec.depth)} × {format(est.spec.height)} in;
              {" "}{format(est.emptyLb)} lb empty / {format(est.fullLb)} lb loaded.
              {" "}Average {format(est.averageWheelLb)} lb per wheel; not a peak or rating.
              {" "}Top track: {format(est.trackReactionLb)} lb is only the minimum force at the moment the rear wheels lift, not a design load. A full pull, a grab at the cap or a shake can put well over that on the track (roughly 1.75× or more). Never stand a leaf on its rail without the top track captured: an unrestrained leaf tips under a modest pull at the top shelf.</p>
            <small>{estimateLabel}. Verify clearances and have the track, wheels and supporting structure reviewed before building.</small>
          </section>;
        })}
    </CardContent>
  </Card>;
}

let root: Root | undefined;
export function renderBookcases(host: HTMLElement, stage?: BookcaseStage, initialVersion?: "v3a" | "v3b") {
  if (!root) {
    const mount = host.ownerDocument.createElement("div");
    host.replaceChildren(mount);
    root = createRoot(mount);
  }
  root.render(<MutinyThemeProvider className="bookcases-card" colorScheme={panelScheme(host)}><BookcasesCard retain stage={stage} initialVersion={initialVersion} /></MutinyThemeProvider>);
}
export function unmountBookcases() {
  root?.unmount();
  root = undefined;
}
