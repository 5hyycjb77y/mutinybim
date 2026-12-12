// SPDX-License-Identifier: Apache-2.0
import { useRef, useState } from "react";
import { Button } from "@permitzip/bim-ui";
import { CutPaper, printableCutList } from "./bookcase-cut-paper";
import { planBookcaseAlternate } from "./bookcase-cuts";
import type { BookcaseOption } from "./bookcase-options";
import { saveBlob } from "./store";

function Alternate({ option }: { option: BookcaseOption }) {
  const [show, setShow] = useState(false);
  const paper = useRef<HTMLDivElement>(null);
  const name = option.version + "-" + option.basis + "-alternate";
  const label = option.version + " · " + option.basis;
  const button = { minHeight: 44, maxWidth: "100%", whiteSpace: "normal" } as const;
  function preview() {
    try {
      const plan = planBookcaseAlternate(option);
      return <>
        <Button style={button} type="button" onClick={() => {
          if (paper.current) saveBlob(printableCutList(paper.current), name + ".html");
        }}>Save printable list</Button>
        <small>Open the downloaded HTML to print the list and all sheet maps.</small>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          {plan.nest.sheets.map((_, i) => <Button style={button} key={i} type="button" onClick={() => {
            const svg = paper.current?.querySelectorAll("svg")[i];
            if (svg) saveBlob(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }),
              name + "-" + (i + 1) + ".svg");
          }}>Save SVG {i + 1}</Button>)}
        </div>
        <div ref={paper}><CutPaper label={label} plan={plan} option={option} /></div>
      </>;
    } catch (error) {
      return <p role="status">Incomplete cut list: {error instanceof Error ? error.message : "check leaf specifications."}</p>;
    }
  }
  return <section aria-label="Bookcase sheet goods" style={{ display: "grid", minWidth: 0, gap: "0.5rem", gridTemplateColumns: "minmax(0, 1fr)" }}>
    <h3>Sheet goods · {label}</h3>
    <p>The study uses a ½ in back. Preview a separate ¼ in back with a proposed kick and cap?
      This changes neither the model nor its mechanics. Confirm the design before cutting.</p>
    <Button type="button" aria-expanded={show} style={button} onClick={() => setShow(!show)}>
      {show ? "Close alternate" : "Preview ¼ in alternate"}
    </Button>
    {show && preview()}
  </section>;
}

export function BookcaseCutList({ option }: { option: BookcaseOption }) {
  return <Alternate key={option.version + option.basis} option={option} />;
}
