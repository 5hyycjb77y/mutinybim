// SPDX-License-Identifier: Apache-2.0
/**
 * Work every control on the door of Showcase sheet G-455, latched and bolted,
 * and report how far the latch and the bolt drew and how far the leaf opened.
 *
 * What a control sets is read from the door's own type, along with what
 * answers its signal. Each result stands beyond the sample floor as a trial copy of the
 * door, and a schedule reads the positions its formulas give. Preview it to
 * walk among the copies, then discard them.
 *
 * Change a formula on the door's type, such as `leaf_turn`, and run it again.
 *
 * Run it: `npm run example -- work-door-hardware`.
 */
import { defineScript, documents, equipment, units } from "@permitzip/bim-script";

const { mm } = units;
const POSITIONS = { latch_back: "latchDrawnMm", bolt_back: "boltDrawnMm", leaf_turn: "leafOpenDeg" } as const;

export default defineScript({
  kind: "layout",
  notes: { publicNote: "Placed trial copies of the working door, one for each control, and read where its latch, bolt and leaf went." },
  reads: { levels: true, kinds: ["part", "part_type", "view"] },
  parameters: {},
  run(ctx) {
    const door = ctx.model.ofKind("part").find((part) => part.mark === "DOOR-1");
    const type = door && ctx.model.find(door.typeId);
    if (!door || type?.kind !== "part_type") {
      ctx.report("Open Showcase", "Use the working door on G-455 for this check.");
      return;
    }
    const uses = type.definition.interactions ?? [];
    type Values = Record<string, string | number | boolean>;
    const rest: Values = { inside: 0, outside: 0, key: 0, spun: 0, missed: 0, open: 0, past: 0, waits: 0 };
    // As a walk does it: the first state that matches how things are leads to the next one.
    const next = (use: (typeof uses)[number], values: Values, to?: number) => {
      const states = use.states ?? [];
      const now = states.findIndex((state) => Object.entries(state.values).every(([name, value]) => values[name] === value));
      const at = to ?? (now + 1) % states.length;
      return { at, values: { ...values, ...states[Math.min(at, states.length - 1)]?.values } };
    };

    const trials = uses.filter((use) => use.trigger === "use").flatMap((use) => [0, 1].map((bolt) => {
      const used = next(use, { ...rest, bolt });
      // What springs back tells the others to move on. What stays says which state it is in.
      const to = use.returnAfterSeconds === undefined ? used.at : undefined;
      const heard = uses.filter((other) => other.trigger === "signal" && use.signal !== undefined && other.signal === use.signal);
      const after = heard.reduce((values, other) => next(other, values, to).values, used.values);
      return { name: `${use.name}, ${bolt ? "bolted" : "latched"}`, after };
    }));

    const copies = trials.map(({ name, after }, i) => ({
      name,
      id: equipment.place(ctx, {
        level: door.levelId, type: door.typeId, mark: `TRIAL-${i + 1}`,
        at: { x: mm(door.position.x - 3000 + 1500 * i), y: mm(door.position.y + 7000) },
        // Its own names, so a lever here opens no other door.
        values: { ...after, link_lever: `trial ${i} levers`, link_key: `trial ${i} key` },
      }).id,
    }));
    const schedule = documents.schedule(ctx, {
      name: "Door hardware trials", classes: ["gen.generic_model"],
      filters: [{ path: "mark", op: "contains", value: "TRIAL-" }],
      columns: ["mark", ...Object.keys(POSITIONS).map((name) => ({ id: name, kind: "field" as const, path: `param.${name}` }))],
    });
    const { rows } = documents.scheduleRows(ctx, schedule);
    for (const { name, id } of copies) {
      const row = rows.find(({ element }) => element === id);
      ctx.report(name, Object.fromEntries(Object.entries(POSITIONS).map(([param, label]) => [label, Math.round(Number(row?.cells[param]) * 10) / 10])));
    }
    ctx.label("Discard these trial doors after reading them");
  },
});
