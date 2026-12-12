// SPDX-License-Identifier: Apache-2.0
import { measureIn, type Measure } from "@permitzip/bim-units";
import type { NestedSheet } from "@permitzip/bim-kernel";
import type { BookcasePair, planBookcaseAlternate } from "./bookcase-cuts";

type Plan = ReturnType<typeof planBookcaseAlternate>;
const inches = (x: Measure) => Number(measureIn(x, "in").toFixed(6));
const pct = (n: number) => n.toFixed(1) + "%";

function SheetMap({ sheet, label }: { sheet: NestedSheet; label: string }) {
  return <svg role="img" aria-label={label} viewBox="0 0 48 96" width="100%" style={{ maxWidth: "16rem" }}>
    <title>{label + " · 48 × 96 in · grain down · alternate only"}</title>
    <rect x={0.05} y={0.05} width={47.9} height={95.9} stroke="currentColor" fill="none" strokeWidth={0.1} />
    {sheet.placements.map(p => {
      const x = inches(p.x), y = inches(p.y), w = inches(p.width), h = inches(p.height);
      // Rotate the identifier down the grain on narrow strips. The adjacent
      // keyed schedule carries full dimensions even for hairline edge caps.
      return <g key={p.id} transform={"translate(" + x + " " + y + ")"}>
        <title>{p.id + " · x " + x + ", y " + y + " in · " + w + " × " + h + " in on sheet"}</title>
        <rect width={w} height={h} fill="currentColor" fillOpacity={0.08} stroke="currentColor" strokeWidth={0.08} />
        <text transform={"translate(" + w / 2 + " " + h / 2 + ") rotate(90)"}
          fontSize={Math.min(2.4, 0.75 * w, h / 3)} textAnchor="middle" dominantBaseline="middle" fill="currentColor">{p.id}</text>
      </g>;
    })}
  </svg>;
}

export function CutPaper({ label, plan, option }: { label: string; plan: Plan; option: BookcasePair }) {
  const { parts, nest } = plan, lookup = new Map(parts.map(p => [p.id, p]));
  const thick = nest.sheets.filter(s => s.stock === "¾ in").length;
  return <section aria-label="Proposed cut list" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
    <h3>{label} · proposed cut list</h3>
    <strong>{parts.length} blanks · {nest.sheets.length} sheets · {pct(nest.yieldPct)} net yield</strong>
    <p>{thick} × ¾ in and {nest.sheets.length - thick} × ¼ in. Each sheet is 48 × 96 in with grain down its length.
      Guillotine estimate with ⅛ in kerf. No perimeter allowance. Yield is blank area divided by opened stock area.</p>
    <p><strong>Not a fabrication release.</strong> Proposed ¼ in backs replace the study’s ½ in backs, split behind the
      centre divider. Do not use the study’s loads or travel as approval. Confirm stiffness, joints, wheel and lock
      cutouts, and pin clearances. Kick fills the lower gap; cap replaces the front ¾ in of the top. Both are proposals.</p>
    <p>TV leaf {option.tv.width} in wide · Book leaf {option.book.width} in wide.
      T = TV leaf, B = book leaf. Dimensions are raw width × height in inches before banding. W/H is the grain axis
      before rotation. Sheet origins are upper left, x right, y down. Locations are in inches, not machine instructions.</p>
    {nest.sheets.map((sheet, i) => {
      const heading = "Sheet " + (i + 1) + " · " + sheet.stock + " · " + pct(sheet.yieldPct);
      return <article key={i}>
        <h4>{heading}</h4>
        <SheetMap sheet={sheet} label={label + " · " + heading} />
        <ul style={{ padding: 0, listStyle: "none" }}>
          {sheet.placements.map(p => {
            const part = lookup.get(p.id)!;
            return <li key={p.id} style={{ marginBottom: "0.5rem", breakInside: "avoid" }}>
              <strong>{part.id} · {part.kind}{part.kind === "Cap" || part.kind === "Kick" ? " (proposed)" : ""}</strong> · {part.widthIn} × {part.heightIn}
              <br />Grain {part.grain === "width" ? "W" : "H"} · band {part.band} · x {inches(p.x)}, y {inches(p.y)}
              {p.rotated ? " · turn 90°" : ""}
            </li>;
          })}
        </ul>
      </article>;
    })}
  </section>;
}

// Clone only the label, static schedule and SVGs rendered above. No application
// shell, input files, report JSON, model, scripts or remote resources.
export function printableCutList(paper: HTMLElement) {
  return new Blob([`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bookcase alternate · proposed cut list</title>
<style>
body{font:11pt/1.35 sans-serif;margin:1rem;color:black;background:white}
article{break-before:page}h4{break-after:avoid}
svg{display:block;width:auto;max-height:7in}
@media print,(min-width:680px){svg{float:left;width:34%;margin-right:4%}ul{margin-left:39%}article{display:flow-root}}
</style><body>`, paper.outerHTML, "</body></html>"], { type: "text/html;charset=utf-8" });
}
