# The Concourse · Moves №189

Synthetic, 40 × 25 m transit cutaway. Open the sealed HTML offline; add `?clip` for the 7.9 s camera pass: hall → pinned strike → relocated bracket and clean index. Reduced motion shows a still. In the local page console, `concourse189.seek(seconds)` seeks the canonical shot. No physical operations, construction advice or life-safety conclusion.

## Replay on the pinned checkout

Base: `99672179e7ae3288f2f5247f7e17f70c55f5b9db`. With that checkout's installed dependencies, from repository root:

```sh
mkdir -p /tmp/nw3-concourse/evidence
node --import tsx tools/nw3-concourse/native-qa.mjs > /tmp/nw3-concourse/evidence/native.json
node --import tsx tools/nw3-concourse/qa.mjs /tmp/nw3-concourse/evidence > /tmp/nw3-concourse/model-qa.json
node tools/nw3-concourse/build.mjs /tmp/nw3-concourse/Concourse-189.html
CHROME_BIN=/path/to/chromium node tools/nw3-concourse/browser-qa.mjs /tmp/nw3-concourse/Concourse-189.html /tmp/nw3-concourse/evidence
```

Use `NW2_PLAYWRIGHT` only if Playwright isn't resolved by Node. Generated shared example sources are rebuilt once after combining lanes. No source changes to Moves or its zero-import reader. The native example is a small real authoring recipe for one wing, not a complete repository model of the scene.

## Scope and witnesses

Both parked poses (0° and 120°) clear all three wings by **at least 300 mm**, verified by rechecking against the bracket box expanded by that amount on all faces. Exactly three moving wings are checked against one fixed bracket inset in a separately drawn cage. The bracket's square section is oriented at 60°. Catch packet accepts Clear over **0–53.30356°** and accepts the interior contact pin of wing 1 at **60°**. The unverified gap between those two numbers is not assigned a state. The wing-local pin is [0.7, 0, 2.05] m. Neo decoration, separate cage/guard structure and people are not included.

The native single wing and plain bracket use the same axes, signed rotation, dimensions and pivot relative to a translated scene and full, explicitly empty link inventory. Native first contact **53.40270996093749–53.40362548828124°** contains the independent **53.40356291589294°** closed form. At first approach the bracket's closest radial/tangential corner is [0.65, −0.05] m in its 60° frame; contact is this corner's projection onto the wing flank equal to 25 mm. Solving as atan2(−.05,.65) − asin(.025/hypot(.65,.05)) relative to 60° gives the target. This is not the same claim as the separate Graph pinned 60° witness.

- **Mid-index hit:** 700 mm bracket radius; 60° witness.
- **Move bracket out:** 1,000 mm radius; all three wings Clear over 0–120° and all other stated scoped rows met.
- **Missing bracket bounds:** 950 mm radius; guard rejects the empty-geometry claim; Not proven, EMPTY prefix.
- **Low beam:** 2,100 mm headroom instead of 2,460; independent Escalator row is short against ≥2,300 mm while rotor remains Clear.

## Census links (no catalog edit)

All nine already covered by the stock 348 physics / 12 declared tally. Link to №189 as a scene/example only, keeping original census basis. The art is illustrative except for the named rigid geometric envelopes.

| Row | Original census | This toy's scoped result |
|---|---|---|
| M078 | CHAIN/GEAR/ROLL/WRAP/CAM | Rigid 1 m step in 1007 mm skirt width = 3.5 mm each side, ≤4 mm. Transfer beam section gives 2460 ≥2300 mm; 2100 is short. No chain-guide load, sag, or transition proof. |
| M079 | CHAIN/GEAR/ROLL/WRAP/CAM | Ideal pitch envelope, 400 mm pitch, 5 m transition radius and 30 mm offset each side: gap ≤3 + 60 sin(0.04 rad) = 5.39936 mm, ≤6 mm. No chain-tooth handover. |
| M080 | CHAIN/GEAR/ROLL/WRAP/FLEX | Real sheaves evaluator bounds open taut belt at 62.1991 m between 62 and 62.7 m. Closed form 2×30 + 2π×0.35. No slippage or tension-response validation. |
| M119 | Native single rotary pair | Ideal folded stop envelope 45 mm ≤50 mm, under declared geometry only. |
| M120 | CHAIN/CAM/CAM-FORCE | Declared indexed landing stays level under ideal detent; no fresh hold dynamics claim. |
| M121 | CHAIN/CAM/CAM-FORCE | Actual three-wing/one fixed light bracket sweep; additional one stationary outer comb coupon enlarged 20 mm stays clear against all wings. Not a full rotor comb/cage analysis. |
| M122 | CHAIN/GEAR/DOF2 | Two 0.9 m rotating wings open at 90°. Projected 50 mm each leaves 650 mm ≥600 mm. |
| M123 | CHAIN/GEAR/WRAP/DOF2 | Two 450 mm ideal parked retract coordinates yield exactly 900 mm ≥900 mm, no timing/overlap claim. |
| M124 | CHAIN/GEAR | One rigid ideal arm clears one fixed floor and adjacent cabinet throughout 0–90°. |

No assertion about Main #883 yet. Opus can feed `evidence/xcheck.json` to the R1 comparison harness using the native single wing—not the whole scene or 60° packet.
