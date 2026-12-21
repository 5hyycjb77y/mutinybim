// SPDX-License-Identifier: Apache-2.0
import { building, checks, defineScript, parts, units, workcells, type StraightSliderAttachment } from "@permitzip/bim-script";

// One stage per empty model. Coordinates are stage-local east, north and up in mm.
// Stock boxes represent equipment envelopes only. No loads or rigging are specified.
export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {
    step: { type: "choice", label: "Stage action", default: "build", choices: [
      { value: "build", label: "Place the kit once" },
      { value: "check", label: "Recheck without edits" },
      { value: "backstage", label: "Park brace backstage" },
      { value: "transport", label: "Return brace to transport" },
    ] },
  },
  notes: { publicNote: "Road show rehearsal. Check the brace separately from the lift." },
  async run(ctx, { step }) {
    if (step === "build") {
      const levelId = building.level(ctx, { name: "Level 1", elevation: units.mm(0) });
      const stock = (name: string, length: number, depth: number, height: number) => {
        const b = parts.part("Road show", { type: name, category: "generic" });
        const span = b.param("span", { label: "Span", value: units.mm(length) });
        b.planSymbol([{ kind: "rect", center: [0, 0], size: [{ param: "span" }, depth] }]);
        return b.box({ length: span, width: units.mm(depth), height: units.mm(height) }, { base: units.mm(-height / 2) });
      };
      const place = (id: string, type: string, x: number, y: number, z: number, definition?: ReturnType<typeof stock>) => {
        ctx.edit({ type: "place_part", levelId, partId: "tour-" + id, typeId: "tour-type-" + type,
          mark: id, position: { x, y }, offsetMm: z, ...(definition ? { partType: definition.build() } : {}) });
      };
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        place("deck-" + (i + 1) + "-" + (j + 1), "deck", -3000 + 2000 * i, 1000 - 1000 * j, 840,
          i === 0 && j === 0 ? stock("Deck panel", 1970, 980, 190) : undefined);
      }
      for (const x of [-3740, 3740]) for (const y of [-1240, 1240]) {
        place("tower-" + (x < 0 ? "W" : "E") + (y < 0 ? "S" : "N"), "tower", x, y, 3330,
          x < 0 && y < 0 ? stock("Truss tower", 392, 392, 4780) : undefined);
      }
      place("bar", "bar", 0, -950, 1320, stock("Lighting bar", 5880, 240, 200));
      // Centre a synthetic 40 mm guide in the 94 mm gap between the west towers and brace.
      const guideX = -3497;
      const guide = stock("Transport guide", 40, 1900, 100);
      guide.datumFrame({ name: "Rail", at: [0, -775, 0], yawDeg: 90 });
      place("guide", "guide", guideX, -175, 3250, guide);
      const brace = stock("Transport brace", 6900, 280, 400);
      brace.datumFrame({ name: "Shoe", at: [guideX, 0, 0], yawDeg: 90 });
      place("brace", "brace", 0, -950, 3250, brace);
      const attachment = {
        format: "mutiny.straight-slider.v1", parent: { partId: "tour-guide", frame: "Rail" }, childFrame: "Shoe",
        from: { name: "Transport", travelMm: 0 }, to: { name: "Backstage", travelMm: 1550 }, parked: "Transport",
      } satisfies StraightSliderAttachment;
      ctx.edit({ type: "set_straight_slider", childId: "tour-brace", attachment });
      ctx.label("Build the road show stage");
    } else if (step === "backstage" || step === "transport") {
      const current = await workcells.checkSavedSlide(ctx, "tour-brace");
      if (current.status.state !== "aligned" || current.status.attachment.parent.partId !== "tour-guide")
        throw new Error("Restore the stage brace and its guide before parking.");
      const at = step === "backstage" ? "Backstage" : "Transport";
      if (current.status.attachment.parked !== at) {
        if (current.check?.answer?.state !== "clear")
          throw new Error("Brace travel is blocked or unproven. Check obstacles and linked inventory.");
        ctx.edit({ type: "park_straight_slider", childId: "tour-brace", at });
        ctx.label("Park the transport brace at " + at);
      }
    }
    const slide = await workcells.checkSavedSlide(ctx, "tour-brace");
    const lift = await checks.move(ctx, { partId: "tour-bar", kind: "slide", localAxis: [0, 0, 1],
      from: units.mm(0), to: units.mm(4020) });
    ctx.report("Stage rehearsal", { alignment: slide.status.state, braceTravel: slide.check?.answer?.state,
      lift: lift.state, contacts: lift.contacts.slice(0, 8).map(c => c.obstacleId),
      parked: slide.status.state === "aligned" ? slide.status.attachment.parked : null });
  },
});
