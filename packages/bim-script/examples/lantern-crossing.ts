import { checks, defineScript } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: {},
  parameters: {},
  // Route a suspended lantern around a tower on two orthogonal rails. Dimensions in metres.
  run(ctx) {
    const receipt = checks.jointGraph({
      graph: {
        drivers: [{ id: "east", range: [-3, 3] }, { id: "north", range: [-3, 3] }],
        joints: [{ id: "carriage", kind: "E", parent: -1, at: [0, 0, 0], axis: 2, q: [{ d: 0 }, { d: 1 }, 0] }],
        seed: [], constraints: [], rows: [],
        bodies: [
          { id: "lantern", frame: 0, shape: { kind: "box", center: [0, 0, 0], half: [0.2, 0.2, 0.2] } },
          { id: "tower", frame: -1, shape: { kind: "box", center: [0, 0, 0], half: [0.6, 1, 1] } },
        ],
        pairs: [[0, 1]], excludeAdjacent: false, maxDepth: 8, maxLeaves: 64,
      },
      motion: { kind: "reach", from: [-2.5, 0], to: [2.5, 0], tube: [0.02, 0.02], attempts: 12 },
    });
    ctx.report("Lantern crossing", { result: receipt.summary, route: receipt.route });
  },
});
