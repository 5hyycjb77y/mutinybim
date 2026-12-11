import { Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Label, NativeSelect } from "@permitzip/bim-ui";
import { DESIGN_CHECK, type CircuitMap } from "./circuits";
import { planLaundry, type LaundryInputs, type UtilityReach } from "./laundry-planner";

const reach = { unknown: "Route not entered; verify the connection location.", near: "Marked near by the user; connection type and route not checked.", far: "Marked far by the user; confirm the route and connection requirements." } satisfies Record<UtilityReach, string>;
const fmt = (n: number) => Number(n.toFixed(2));
const assumed = "Planning assumptions";
const ventFields = [
  ["straightFt", "Straight duct length (ft)"], ["elbows90", "Number of 90° elbows"],
  ["penaltyFt", "Assumed equivalent length per 90° elbow (ft)"], ["maximumFt", "Entered equivalent-length limit (ft)"],
] as const;
const field = { minHeight: 44, minWidth: 0, width: "100%" };

export function LaundryCard({ map, room, input }: { map: CircuitMap; room: string | null; input: LaundryInputs }) {
  const plan = planLaundry(map, room, input);
  return <Card>
    <CardHeader>
      <CardTitle>Laundry planner</CardTitle>
      <CardDescription>{DESIGN_CHECK} No installation, fit, spare capacity or code verdict.</CardDescription>
    </CardHeader>
    <CardContent style={{ display: "grid", gap: "0.6rem" }}>
      <Field>
        <Label htmlFor="laundry-layout">Layout</Label>
        <NativeSelect id="laundry-layout" data-laundry="layout" defaultValue={input.layout} style={field}>
          <option value="side-by-side">Side by side</option><option value="stacked">Stacked</option>
        </NativeSelect>
        <small>{input.layout === "stacked" ? "Confirm the pair is approved for stacking and has the required service access." : "Verify the pair’s actual footprint, loading access and service gaps."} Layout does not change the electrical estimate.</small>
      </Field>
      <Field>
        <Label htmlFor="laundry-dryer">Dryer</Label>
        <NativeSelect id="laundry-dryer" data-laundry="dryer" defaultValue={input.dryer} style={field}>
          <option value="dryer">Conventional electric</option>
          <option value="dryer-hp-120">Heat pump, 120 V assumption</option>
          <option value="dryer-hp-240">Heat pump, 240 V assumption</option>
        </NativeSelect>
      </Field>
      <section aria-label="Circuits">
        <h3>Circuits · design check</h3>
        {!room && <p>Laundry room not identified. The appliance groupings are unknown.</p>}
        <ul>{plan.appliances.map(a => <li key={a.kind}>
          <b>{a.equipment.label}:</b> {assumed}: {a.equipment.volts} V / {a.equipment.own?.amps} A typical circuit allowance, not a wiring recommendation.
          {" "}{a.breaker ? `Existing appliance: breaker ${a.breaker.slot} (${a.breaker.amps} A entered), ${a.source === "observed" ? "dated breaker map observation" : "saved assumption, not field-mapped"}.`
            : a.source === "conflict" || a.source === "ambiguous" ? "Existing circuit unresolved: conflicting observations or multiple possible appliances." : "Existing circuit unknown."}
        </li>)}</ul>
        {plan.sharedListedBreaker && <small>Both appliances point to the same breaker in the available data. Have the grouping checked.</small>}
        <p>Verify exact equipment ratings and the existing wiring with an electrician before deciding on reuse or changes.</p>
      </section>
      <section aria-label="Panel inventory">
        <h3>Panel room · design check</h3>
        <p>If both allowances need new circuits, the scenario uses {plan.positionsIfBothNew} nominal breaker positions.{" "}
          {plan.panel.state === "unknown" ? "Panel inventory is missing or ambiguous."
            : `${plan.panel.unlisted} positions unlisted in the entered inventory; ${plan.panel.state === "short-on-paper" ? "fewer than this scenario needs on paper." : "this count alone does not show that the breakers fit."}`}</p>
        <p>Existing dwelling design estimate (CEC 8-200 method already used in Circuits): {plan.baseline.amps} A.
          {" "}{plan.projected ? `Modeled laundry scenario: ${plan.projected.amps} A; replaces uniquely identified active appliances in this room, otherwise adds an allowance.` : "No scenario estimate: the room or existing appliances are ambiguous."}
          {" "}Available panel and service capacity not assessed.</p>
      </section>
      <section aria-label="Dryer vent">
        <h3>Vent route · design check</h3>
        <Field>
          <Label htmlFor="laundry-vent">Selected model’s vent setup</Label>
          <NativeSelect id="laundry-vent" data-laundry="ventMode" defaultValue={input.ventMode} style={field}>
            <option value="unknown">Not confirmed</option><option value="ducted">Ducted model</option>
            <option value="ventless-model">Confirmed ventless model (user input)</option>
          </NativeSelect>
        </Field>
        {input.ventMode === "ducted" && <div style={{ display: "grid", gap: "0.5rem", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 12rem), 1fr))" }}>
          {ventFields.map(([key, caption]) => <Field key={key}>
            <Label htmlFor={`laundry-${key}`}>{caption}</Label>
            <Input id={`laundry-${key}`} data-laundry={key} type="number" inputMode={key === "elbows90" ? "numeric" : "decimal"} min={0} step={key === "elbows90" ? 1 : "any"}
              defaultValue={Number.isFinite(input[key]) ? input[key] : ""} style={field} />
          </Field>)}
        </div>}
        <p>{plan.vent.state === "estimated"
          ? `${fmt(plan.vent.equivalentFt)} ft equivalent, ${plan.vent.exceedsEnteredLimit ? "over" : "at or under"} the entered ${fmt(plan.vent.maximumFt)} ft planning limit.`
          : plan.vent.state === "ventless-model" ? "No exhaust route assumed; verify any condensate and ventilation requirements."
            : "Vent comparison not available. Confirm vent setup and, if ducted, enter length and elbows."}</p>
        <small>These values are editable comparison inputs, not limits for a real installation. Verify all fitting losses, equipment instructions and applicable code.</small>
      </section>
      <section aria-label="Water and drain">
        <h3>Water and drain · design check</h3>
        {(["water", "drain"] as const).map(key => <Field key={key}>
          <Label htmlFor={`laundry-${key}`}>{key === "water" ? "Water connection" : "Drain connection"}</Label>
          <NativeSelect id={`laundry-${key}`} data-laundry={key} defaultValue={input[key]} style={field}>
            <option value="unknown">Unknown</option><option value="near">Near (user input)</option><option value="far">Far (user input)</option>
          </NativeSelect>
          <small>{reach[input[key]]}</small>
        </Field>)}
      </section>
    </CardContent>
  </Card>;
}
