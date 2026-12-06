// Written by hand from the Station 9 tender reads: candidate 45 is candidate 44 plus this step.
//
// Puts the outdoor design conditions that the tender's mechanical schedules print on the model's site, so the
// thermal compiler sizes against them and not its built-in defaults. Each value is read from sheet M7.1-R0:
//   winter: ERV-1 and ERV-2, recovery core winter performance, entering air -40 F / -40 C;
//   summer: MUA-1, a make-up air unit (outdoor air only), packaged DX cooling at 87F EAT (note 1).
// Taking those two entering-air temperatures as the design days is a modelling choice: the tender prints no other
// outdoor design temperature and names no climate table.
//
// Left out, because the tender doesn't print them: latitude, longitude and time zone. The kit's location record
// needs a latitude and a longitude, so the site address and the main-floor elevation wait for them. Also left out:
// a coincident summer wet bulb, daily ranges, dates, wind and sky clearness. The thermal compiler's defaults stand
// for everything this step doesn't author.
import { building, defineScript, units } from "@permitzip/bim-script";

const CLIMATE = { source: "Tender 543-2022B (City of Winnipeg), M7.1-R0: ERV winter and MUA-1 cooling entering air" };
const CONDITIONS = [
  {
    id: "winter-m71-erv",
    label: "Winter heating: M7.1-R0 ERV winter entering air, -40 C",
    season: "winter",
    basis: "heating_dry_bulb",
    dryBulb: units.of("temperature", -40, "degC"),
  },
  {
    id: "summer-m71-mua1",
    label: "Summer cooling: M7.1-R0 MUA-1 cooling entering air, 87 F",
    season: "summer",
    basis: "cooling_dry_bulb",
    dryBulb: units.of("temperature", 87, "degF"),
  },
] as const;

// The site as the kernel stores it (dry bulb in degrees C to two decimals), so a second run makes no edit.
const stored = CONDITIONS.map(({ dryBulb, ...rest }) => ({ ...rest, dryBulbC: Math.round(units.in_(dryBulb, "degC") * 100) / 100 }));
const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

export default defineScript({
  kind: "layout",
  reads: { levels: true },
  parameters: {},
  run(ctx) {
    ctx.label("Station 9 site: the tender's outdoor design conditions");
    const site = building.siteLocation(ctx);
    const same = canon(site.designConditions) === canon(stored) && canon(site.climate ?? {}) === canon(CLIMATE);
    if (!same) building.setSiteLocation(ctx, { climate: CLIMATE, designConditions: CONDITIONS });
    ctx.report("Station 9 site, candidate 45", {
      designConditions: stored.map((c) => `${c.id} ${c.dryBulbC} C`).join("; "),
      location: site.location ? "authored earlier" : "not authored: the tender prints no latitude or longitude",
    });
  },
});
