# `@permitzip/bim-pack-fabric`

Opt-in MutinyBIM add-on (namespace `fabric`) for **cable-net form-finding by the linear Force Density Method (Schek 1974)**, built strictly on `@permitzip/bim-pack/runtime`.

## What this is — and what it is not

This pack solves equilibrium shapes, branch tensions, 3D anchor pull vectors, nodal force residuals, and planarity for **pin-jointed cable nets** given fixed anchors, positive force densities ($q_e = T_e / L_e > 0$ in kN/m), and optional nodal loads (kN).

**It is a cable net found by force density. It is not a fabric membrane, and it says nothing about wind, stretch, or cutting patterns.**

- No biaxial membrane stiffness, warp/weft orthotropy, or wrinkling.
- No aerodynamic / wind pressure loading or snow ponding analysis.
- No elastic elongation, prestress relaxation, or compensated cutting patterns.
- Anchor pull vectors (`pull_on_anchor_kN`) are the forces the cable net puts **on** each anchor; reverse all three signs for the support reaction the anchor puts on the net.

## Contributions

| Kind | ID | Purpose |
| --- | --- | --- |
| Calc (`CALC_POINT`) | `fabric.force_density` | Equilibrium node positions (m), per-branch lengths & tensions (kN), 3D `pull_on_anchor_kN` vectors, independent nodal residuals, and `planar` flag |
| Calc sheet (`CALC_SHEET_POINT`) | `fabric.cable_net_calc` | Live structural calculation block executing `fabric.force_density` in metric (`m`, `kN`) or US (`ft`, `kip`) units; refuses bad input with no numbers |
| Pack read (`PACK_READ_POINT`) | `fabric.showcase_commands` | Builds opt-in Showcase sheet `FAB-001` comparing Saddle (3D curved) vs. Flat (level corners, flat warning) side by side |

## Limits it holds to

- Node IDs are kept as written. The calc refuses one with spaces before or after it, and the name `__proto__`.
- A net whose lengths, forces or sums overflow, or are lost to zero, is refused with the code `out_of_range`.
- Far from zero, stored positions are rounded: about 1e-9 m at a northing of 5,526,000 m, enough to miss the 1e-9 kN balance check. The solution's `local` holds the frame it was solved in, so replay the check there: `checkEquilibrium({ ...input, anchors_m: local.anchors_m }, local.free_m)`.

## Opt in

```bash
MUTINYBIM_OPT_IN_ADDONS=@permitzip/bim-pack-fabric npm run mcp
```

Inside a MutinyBIM script on a model that pins `fabric`:

```ts
const res = ctx.calc({
  calc: "fabric.force_density",
  inputs: {
    anchors_m: {
      A1: [2, 2, 1],
      A2: [-2, 2, -1],
      A3: [-2, -2, 1],
      A4: [2, -2, -1],
    },
    branches: [
      { from: "A1", to: "C", q_kN_per_m: 2 },
      { from: "A2", to: "C", q_kN_per_m: 2 },
      { from: "A3", to: "C", q_kN_per_m: 2 },
      { from: "A4", to: "C", q_kN_per_m: 2 },
    ],
  },
});
```

## Example

Run the standalone four-corner sail example from the repository root:

```bash
node node_modules/tsx/dist/cli.mjs packages/bim-pack-fabric/examples/run-example.ts
```
