/**
 * Reads the fidelity marker on one imported element. A marker describes what
 * the importer simplified and the reason it did so. Authored or exact-read
 * geometry has no approximation marker.
 *
 * Run locally with `npm run example -- geometry-approximation-review`.
 */
import { building, defineScript } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { kinds: ["wall", "slab", "column", "beam", "part", "component"] },
  parameters: { element_id: { type: "text", label: "Imported element id", default: "showcase-approximate-import-wall" } },
  run(ctx, values) {
    const element = [
      ...ctx.model.ofKind("wall"), ...ctx.model.ofKind("slab"), ...ctx.model.ofKind("column"),
      ...ctx.model.ofKind("beam"), ...ctx.model.ofKind("part"), ...ctx.model.ofKind("component"),
    ]
      .find((candidate) => candidate.id === values.element_id);
    if (!element) {
      ctx.report("Imported body fidelity", {
        elementId: values.element_id,
        status: "missing",
        reasons: [],
        note: "No element with this id is available. Run with --showcase or provide an imported element id.",
      });
      return;
    }
    ctx.report("Imported body fidelity", building.geometryApproximation(ctx, values.element_id));
  },
});
