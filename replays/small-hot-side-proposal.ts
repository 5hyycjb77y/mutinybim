import { defineScript, plumbing } from "@permitzip/bim-script";

export default defineScript({
  kind: "route",
  reads: { calc: ["plumbing.size_system"] },
  parameters: {},
  run(ctx) {
    const readings = ["sys-cw", "sys-hw"].map((system) => {
      const result = ctx.calc({ calc: "plumbing.size_system", inputs: { system_id: system }, plumbingEdition: "2021" });
      if (!result.ok) throw new Error(result.reason);
      const kit = plumbing.sizeSystem(ctx, { system, plumbingEdition: "2021", apply: true, allowSmaller: true });
      if (!kit.ok) throw new Error(kit.reason ?? "Could not read the size proposal");
      const detail = result.run.detail as {
        maxVelocityFps: number;
        proposals: Array<{
          segmentId: string;
          carries: string;
          demandBasis: string;
          proposedIn: number;
          governs: string;
          velocityFps: number;
        }>;
      };
      const proposals = detail.proposals.filter((p) => system === "sys-cw" || p.segmentId === "hw1-s1");
      if (!proposals.length) throw new Error("Missing inlet or outlet proposal for " + system);
      return {
        system,
        maxVelocityFps: detail.maxVelocityFps,
        queuedSizeChanges: kit.applied,
        proposals: proposals.map(({ segmentId, carries, demandBasis, proposedIn, governs, velocityFps }) => {
          if (carries !== "4.5 WSFU, 5.7 gpm" || demandBasis !== "hunter_main" ||
              !kit.proposals.some((p) => p.segmentId === segmentId && p.proposedIn === proposedIn && p.applied)) {
            throw new Error("Unexpected proposal " + JSON.stringify({ system, segmentId, carries, demandBasis, proposedIn }));
          }
          return { segmentId, carries, demandBasis, proposedIn, governs, velocityFps };
        }),
      };
    });
    ctx.label("Preview the small hot side pipe proposals");
    ctx.report("Small hot side", readings);
  },
});
