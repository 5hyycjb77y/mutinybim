import { useState, type ReactNode } from "react";
import { bookcaseOption, type BookcaseOption, type BookcaseVersion, type WidthBasis } from "./bookcase-options";
import { Button } from "@permitzip/bim-ui";

export function BookcaseOptionsPanel({ renderCutList }: { renderCutList?: (option: BookcaseOption) => ReactNode }) {
  const [version, select] = useState<BookcaseVersion>("v3a");
  const [basis, size] = useState<WidthBasis>("model");
  const option = bookcaseOption(version, basis);
  return <section className="bookcase-options" aria-label="Compare bookcase options">
    <h3>Compare bookcase options</h3>
    <div role="group" aria-label="Option">
      {(["v3a", "v3b", "v2b"] as const).map(v =>
        <Button key={v} type="button" aria-pressed={version === v} data-archive={v === "v2b"} onClick={() => select(v)}>
          {v === "v2b" ? "v2b · superseded" : v}
        </Button>)}
    </div>
    <div role="group" aria-label="Two sets of widths">
      {(["model", "tape"] as const).map(b =>
        <Button key={b} type="button" disabled={version === "v2b"} aria-pressed={version !== "v2b" && basis === b} onClick={() => size(b)}>
          {b === "model" ? "Model-sized" : "Tape-sized"}
        </Button>)}
    </div>
    {version !== "v2b" && renderCutList?.(option)}
  </section>;
}
