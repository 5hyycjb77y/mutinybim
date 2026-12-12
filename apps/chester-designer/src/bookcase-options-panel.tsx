import { Button } from "@permitzip/bim-ui";
import { useState, type ReactNode } from "react";
import { bookcaseOption, reportRevision, type BookcaseOption, type BookcaseVersion, type LeafReport, type WidthBasis } from "./bookcase-options";

const amount = (n: number) => Number(n.toFixed(3)).toLocaleString("en-US", { maximumFractionDigits: 2 });
const track = "Top track minimum at wheel lift, not a design load";
const plans = {
  v3a: "Unequal travel. Both leaves park outside the opening. Push both to close.",
  v3b: "One push. The TV leaf closes alone. The book leaf stays parked.",
  v2b: "Superseded. Original 52 in study only, not a fit for the taped opening.",
};

function Plan({ option: { data, tv, book }, closed }: { option: BookcaseOption; closed: boolean }) {
  const jamb = data.opening / 2;
  const tvStart = -jamb - data.tvGap - tv.width + (closed ? data.tvTravel : 0);
  const bookStart = jamb + data.bookGap - (closed ? data.bookTravel : 0);
  const edge = data.run / 2;
  const label = closed ? "Closed" : "Parked";
  return <div>
    <small>{label}</small>
    <svg width="100%" viewBox={[-edge - 1, -2, data.run + 2, tv.depth + 10].join(" ")}
      role="img" aria-label={label + " plan: TV on left, books on right"}>
      <path d={`M ${-edge} 0 H ${-jamb} M ${jamb} 0 H ${edge}`} fill="none" stroke="var(--mutiny-text)" strokeWidth="2" />
      <path d={`M ${-jamb} 1 v 15 M ${jamb} 1 v 15`} stroke="var(--mutiny-muted)" strokeDasharray="1 1"/>
      {([[tvStart, tv, "TV"], [bookStart, book, "Books"]] as const).map(([x, leaf, name]) =>
        <g key={name}>
          <rect x={x} y="3" width={leaf.width} height={leaf.depth} stroke="var(--mutiny-selection)"
            fill={leaf.tv ? "var(--mutiny-accent-subtle)" : "var(--mutiny-field)"} />
          <text x={x + leaf.width / 2} y="9.5" fontSize="6" textAnchor="middle" fill="var(--mutiny-text)">{name}</text>
          {leaf.tv && <path d={`M ${x + (leaf.width - leaf.tv.width) / 2 + (leaf.tvOffset ?? 0)} 13 h ${leaf.tv.width}`}
            stroke="var(--mutiny-text)" strokeWidth="1.5" />}
        </g>)}
    </svg>
  </div>;
}

export function LiftWarning({ name, report }: { name: string; report: LeafReport }) {
  const { oneBayLiftG, worstLiftG, targetG } = report;
  const oneBay = oneBayLiftG <= targetG;
  const lift = oneBay ? oneBayLiftG : worstLiftG;
  if (lift > targetG) return null;
  const precision = lift.toFixed(2) === targetG.toFixed(2) && lift !== targetG ? 4 : 2;
  return <p className="leaf-warning">
    <strong>{name} · Soft-close warning</strong><br />
    {oneBay ? "One bay loaded" : "Worst fill"}: {lift.toFixed(precision)} g {lift < targetG ? "<" : "="} {targetG.toFixed(precision)} g.
    {" "}The target can lift the trailing row. Have the stop reviewed.
  </p>;
}

function LeafTable({ name, report }: { name: string; report: LeafReport }) {
  const { empty, full, fullLiftG, oneBayLiftG, worstLiftG } = report;
  return <div className="leaf-loads">
    <LiftWarning name={name} report={report}/>
    <table>
      <caption>{name} · {track}</caption>
      <thead><tr><th scope="col">Estimate</th><th scope="col">Empty</th><th scope="col">Full</th></tr></thead>
      <tbody>
        {([
          ["Weight (lb)", "lb"], ["Restoring moment (in·lb)", "restoreInLb"],
          ["Shelf minimum (lb)", "shelfMinLb"], ["Cap minimum (lb)", "capMinLb"], ["Hanging case minimum (lb)", "childMinLb"],
        ] as const).map(([label, field]) => <tr key={field}>
          <th scope="row">{label}</th><td>{empty[field].toFixed(1)}</td><td>{full[field].toFixed(1)}</td>
        </tr>)}
      </tbody>
    </table>
    <p>Trailing-wheel lift (first row): {fullLiftG.toFixed(3)} g full, {oneBayLiftG.toFixed(3)} g one bay, {worstLiftG.toFixed(3)} g worst fill.</p>
  </div>;
}

export function BookcaseOptionsPanel({ renderCutList, initialVersion }: { initialVersion?: BookcaseVersion; renderCutList?: (option: BookcaseOption) => ReactNode }) {
  const [version, select] = useState<BookcaseVersion>(initialVersion ?? "v3a");
  const [basis, size] = useState<WidthBasis>("model");
  const option = bookcaseOption(version, basis);
  const { data, tv, book } = option;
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
    <div aria-live="polite">
      <strong>{amount(option.clearIn)} in clear when open</strong>
      <p>{plans[version]}{data.tvGap < 0 && ` Parked TV leaf covers ${amount(-data.tvGap)} in of the opening.`}</p>
    </div>
    <small>{version === "v2b" ? "Legacy sizing" : "Taped opening: 56.5 × 80 in"} · {data.run} in run
      {version === "v2b" ? "." : basis === "tape" ? " (56 in each side; design only)." : " (rounded model run)."}
      {" "}Travel not verified. These widths are estimates, not site clearances.
    </small>
    <Plan option={option} closed={false}/>
    <Plan option={option} closed/>
    <small>Dashed jambs · solid TV bar · inches</small>
    {([tv, book] as const).map(leaf => {
      const key = leaf.tv ? "tv" : "book";
      return <div key={key}>
        <strong>{leaf.label}</strong> · {leaf.width} × {leaf.depth} × {leaf.height} in
        <p>{data[key].shelfFt} shelf ft · {amount(leaf.tv ? data.tvTravel : data.bookTravel)} in travel</p>
        <LeafTable name={leaf.label} report={data[key]}/>
      </div>;
    })}
    <small>Report inputs {reportRevision.slice(0, 8)} · ½ in back · full at {tv.booksPerFt[1]} lb/ft.
      {" "}Shelf and cap: 50 lb pull. Hanging case: 120 lb at front plus 25 lb pull.
      {" "}Without lateral rail restraint the guide may carry the entire pull. Keep the top track captured.
      {" "}No hardware or site check. Verify with a qualified reviewer.</small>
    {version !== "v2b" && renderCutList && <div key={version + basis}>{renderCutList(option)}</div>}
  </section>;
}
