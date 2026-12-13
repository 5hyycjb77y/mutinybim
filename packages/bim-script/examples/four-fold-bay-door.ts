import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Check three synthetic four-fold door halves as linkages: one folds clear, one meets a hose cabinet, one binds on its track." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "Level 1", elevation: units.mm(0) });
    const box = (type: string, length: number, width: number, height: number) => {
      const part = parts.part("Four-fold study", { type, category: "generic" });
      part.planSymbol([{ kind: "rect", center: [0, 0], size: [length, width] }]);
      return part.box({ length: units.mm(length), width: units.mm(width), height: units.mm(height) }).build();
    };
    // Keep this synthetic study separate from the Showcase building. Invented dimensions.
    // With a host that attests a complete link inventory: A is Clear, B is Blocked with a
    // first-contact bracket, C is Not proven past its bind. Without one, A cannot be Clear
    // and B withholds its bracket: an unread link could be anywhere.
    const a = 1066.8, deg = 180 / Math.PI;
    const bays = [
      { bay: "A", trackMm: 40, cabinet: false },
      { bay: "B", trackMm: 40, cabinet: true },
      { bay: "C", trackMm: -20, cabinet: false },
    ];
    ctx.label("Check three four-fold door halves");
    bays.forEach(({ bay, trackMm, cabinet }, k) => {
      const hinge = { x: -30000 + 4000 * k, y: -12000 };
      // Each leaf is drawn at the closed pose: the far leaf's edge sits on the track at y = trackMm.
      const tilt = Math.asin(trackMm / a);
      const id = (s: string) => `study-${bay.toLowerCase()}-${s}`;
      ctx.edit({ type: "place_part", partId: id("jamb"), typeId: id("jamb-type"), levelId,
        partType: box("Jamb", 300, 600, 4267), position: { x: hinge.x - 210, y: hinge.y }, mark: `JAMB-${bay}` });
      ctx.edit({ type: "place_part", partId: id("leaf-1"), typeId: id("leaf-1-type"), levelId,
        partType: box("Leaf", a, 50, 4267), position: { x: hinge.x + a / 2, y: hinge.y }, mark: `FD-${bay}1` });
      ctx.edit({ type: "place_part", partId: id("leaf-2"), typeId: id("leaf-2-type"), levelId,
        partType: box("Leaf", a, 50, 4267), position: { x: hinge.x + a + (a / 2) * Math.cos(tilt), y: hinge.y + (a / 2) * Math.sin(tilt) },
        rotationDeg: tilt * deg, mark: `FD-${bay}2` });
      if (cabinet) ctx.edit({ type: "place_part", partId: id("cabinet"), typeId: id("cabinet-type"), levelId,
        partType: box("Hose cabinet", 300, 300, 1200), position: { x: hinge.x + 550, y: hinge.y + 650 }, mark: `HC-${bay}` });
      // Jamb hinge, fold hinge, a roller at the far edge, and the head track at y = trackMm.
      const answer = checks.move(ctx, { kind: "chain", frame: { originMm: [hinge.x, hinge.y, 0], plane: "xy" },
        chain: { ground: "frame", driver: "jamb",
          links: [{ id: "frame" }, { id: "jambLeaf" }, { id: "farLeaf" }, { id: "carriage" }],
          joints: [
            { id: "jamb", kind: "R", a: "frame", b: "jambLeaf", at: { a: [0, 0], b: [0, 0] } },
            { id: "fold", kind: "R", a: "jambLeaf", b: "farLeaf", at: { a: [a, 0], b: [0, 0] } },
            { id: "roller", kind: "R", a: "farLeaf", b: "carriage", at: { a: [a, 0], b: [0, 0] } },
            { id: "track", kind: "P", a: "frame", b: "carriage", line: { at: [0, trackMm], dir: [1, 0] }, point: [0, 0] },
          ] },
        links: { jambLeaf: id("leaf-1"), farLeaf: id("leaf-2") },
        start: { jambLeaf: { x: 0, y: 0, deg: 0 }, farLeaf: { x: a, y: 0, deg: tilt * deg }, carriage: { x: a + a * Math.cos(tilt), y: trackMm, deg: 0 } },
        from: units.deg(0), to: units.deg(88) });
      ctx.report(`Bay ${bay}`, { state: answer.state, verdict: answer.proof.verdict, reasons: answer.proof.reasons,
        foldedTo: answer.prefix.travel, firstContact: answer.firstContact, contacts: answer.contacts,
        unresolved: answer.unresolvedEvidence.slice(0, 3), assumes: answer.proof.assumes.map((x) => x.id),
        witness: { digest: answer.proof.witness.digest, state: answer.proof.witness.state } });
    });
  },
});
