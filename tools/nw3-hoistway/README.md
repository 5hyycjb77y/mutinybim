# The Hoistway · Moves №188

Open the assembled HTML offline. Scrub the cage, switch presets, and run the exact packet through the Move reader. The repaired part of the reel is a side-by-side-in-time illustration; choose **Tube cut back** to obtain its own checked receipt. No field, hardware or installation claims.

On the pinned round-26 tree `99672179e7ae3288f2f5247f7e17f70c55f5b9db`, Node with the repository dependencies:

```sh
node tools/nw3-hoistway/build.mjs Hoistway-188.html
node --import tsx tools/nw3-hoistway/qa.mjs
node --import tsx tools/nw3-hoistway/native-qa.mjs xcheck.json
node --import tsx tools/nw3-hoistway/controls/simulation.mjs
CHROME_BIN=/tmp/chromium NW2_PLAYWRIGHT=/path/to/playwright node tools/nw3-hoistway/browser-qa.mjs Hoistway-188.html evidence
node packages/bim-script/scripts/write-examples.mjs
```

## Catch and scope

A rigid 1.5 × 3.0 × 2.3 m cage translates 0–30 m along z; the fixed plain box is 950 × 80 × 50 mm, entering the cage footprint 150 mm in the catch fixture (the 200 mm projection is measured from the tie face 50 mm behind the cage plane). The box bottom is 14.0 m; its top is 14.05 m. The two parked poses have 11.7 m and 15.95 m z separation. Vertical interval intersection at a fixed positive horizontal overlap gives exact contact limits: `tube.lower − cage.upper ≤ z ≤ tube.upper − cage.lower`. Independent seven edge probes and 121 uniform poses compared this to the graph reader; native command separately reports the cutoff.

The stock graph solver seeks a contact candidate. Its generic sampler misses this thin corner overlap on the full-range request, so fixture code offers an interior point obtained from intersecting the two boxes' coordinate intervals. The graph witness replays against the same constraint grammar unchanged and independently confirms the candidate at 12.875 m. It intentionally reports EMPTY prefix. It is not the first-contact answer. The native script separate closed-contact answer is 11,700 mm entry and 14,050 mm exit, with prefix excluding the endpoint, complete empty linked inventory and zero unresolved obstacles. No main #883 replay was performed here; `xcheck.json` gives Opus identical native geometry. No minimum-clearance field is invented for the native translation API. The missing-bounds fixture has an explicit guard rather than deleting the obstacle.

## Census handoff (#188)

All eight rows are already covered by the pinned census (348 physics, 12 declared overall). Suggest attaching this toy as a **scoped example**, not updating engine coverage. M077 is a complete one-cage-versus-one-fixed-box stroke only; the others visualize mechanism families and check scoped, ideal conditions.

| Row | Toy result | Existing census basis |
|---|---|---|
| M069 | Declared casing 11.2 m ≥ 11 m; 10.5 m is short | Direct envelope |
| M070 | Ideal car travel 2× jack travel; no slip or rope elasticity | CHAIN, ROLL, WRAP |
| M071 | Ideal 2,544.69 N at 4 kPa > 1,863.26 N at 190 kg; 340 kg is short | Direct prismatic envelope |
| M072 | 30 mm declared parked overlap ≥ 25 mm; panel difference 8 kg ≤ 10 kg | CHAIN, WRAP |
| M073 | Declared 1,100 mm full opening ≥ 900 mm | CHAIN, ROLL, WRAP |
| M074 | Fast / slow = 2; 950 mm ≥ 900 mm; 800 mm is short | CHAIN, ROLL, WRAP |
| M076 | Absolute imbalance 20 kg empty and 30 kg full ≤ 35 kg | CHAIN, GEAR, WRAP |
| M077 | Blocked at strict interior pose 12.875 m; cut back clears; missing exact bounds Not proven | CHAIN, GEAR, ROLL; this scene uses scoped translational envelope |

The controls folder contains a software-only, receipt-gated teaching card. No schematic, layout, BOM, limit setting, netlist, or enclosure fit was claimed. Physical Safari/iPhone and upstream #883 require independent follow-up. No real places or equipment identities.
