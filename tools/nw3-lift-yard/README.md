# The Lift Yard · Moves №187

Synthetic Night Works III study. Start from the fork's round 26 tree at
`99672179e7ae3288f2f5247f7e17f70c55f5b9db`. With its dependencies installed
and the patch applied:

```sh
node --import tsx tools/nw3-lift-yard/qa.mjs
node --import tsx tools/nw3-lift-yard/native-qa.mjs
node tools/nw3-lift-yard/build.mjs /tmp/Lift-Yard-187.html
CHROME_BIN=/path/to/chromium node tools/nw3-lift-yard/browser-qa.mjs /tmp/Lift-Yard-187.html /tmp/lift-yard-evidence
node packages/bim-script/scripts/write-examples.mjs
```

The HTML is offline, including its authoring controls and independent reader.
`?clip` opens on a 9.6 second sequence: across the yard, boom to checked
overlap, then repaired sweep. `window.liftYard187.seek(seconds)` seeks the
same sequence through requestAnimationFrame. Without WebGL, the model and
receipt remain available; no physical handset or Safari run is claimed.

## Primary geometry

3D scene: 30 × 20 × 12 m atrium cutaway. The exact certificate is scoped to a
6.0 × 0.4 × 0.4 m rigid upper boom at a 4 m hinge and a fixed
0.15 × 10.0 × 0.15 m main. Positive displayed angles rotate around local −Y.
The real bundled Moves graph reader accepts 35° as an overlap witness and
accepts no clear prefix in that receipt. It is not a first-contact claim.
Both isolated endpoints clear under a conservative +2.0 m obstacle
expansion; independent planar separating-axis margins are 2.595 m and
2.575 m along the best separating axes at 0° and 70° respectively.

The native example exactly matches this pair at translated synthetic
coordinates. Its `xcheck` report is last; the moving composition offsets
its local hinge 200 mm above the bottom insertion datum. With complete,
explicitly empty linked inventory, the native witness proves first contact
between 31.51901245° and 31.51954651°. That contains the independent
first-contact calculation 31.51937656°, the solution of
`θ = atan2(2.795, 4.175) − asin(0.2 / hypot(4.175, 2.795))`.
The independent SAT check uses the four rectangle face normals (see
Gottschalk, Lin & Manocha, *OBBTree*, SIGGRAPH 1996) and samples the overlap
from 31.52–38.49° at 0.01° increments. Those samples are corroboration,
not a proof of the swept interval.

The brief's suggested +1.0 m repair still blocks at 42° with its exact
dimensions. Raise main uses +2.3 m, which the reader clears from 0–70°.
Grazing raises the main about 1.659 m to place its near corner on the upper
boom tip-corner circle. The reader only certifies 0–45.98022461° and
reports `Not proven` after exhausting the leaf budget. Neither contact
nor clearance is claimed past that prefix.
Missing exact sprinkler bounds are `Not proven` because the geometry
presence guard stops the check; the reader does not accept an empty
obstacle list as Clear. No lower boom, basket, platform transport,
luff-in-motion, drive interlock, load chart, floor loading or site
clearance is asserted.

## Existing census links to propose

All five are already fully covered in the pinned census. The links below
are scoped toy references, not additional coverage or certification.

| Row | Existing basis and №187 scope | Normal result |
|---|---|---|
| M086 | Closed scissor R/P/ROLL model; ideal horizontal pin actuator and fixed-angle table endpoints | 1,501.153 mm stroke ≥1,500; 23.523 kN ≤30. Low-angle 9° exceeds the declared force band. |
| M087 | ND tied scissor stages; four depicted constant-length stages, independently compared full-height rail top/duct bottom | 350 mm ≥300. Stress deck is 8.3 m. |
| M088 | Tier carried-plane luff and extension; fixed 50° with declared radial extension only | 10.285 m ≤12. Stress telescope extension is 11 m. |
| M089 | Tier carried-plane and level basket; toy checks only the rigid upper arm against the independently described fixed main | 35° Blocked, +2.3 m Clear, missing bounds Not proven. |
| M090 | Existing multi-stage guided R/P/ROLL/WRAP composition; endpoint rail/fitting height comparison only | 240 mm ≥200. Stress mast is 9.25 m. |

For M086 the dimension change from the initial brief instantiates its
otherwise unspecified low angle / load law: ideal frictionless pin span
2.02 m, start 12°, end 72°, vertical 5 kN load. The motion is
`h = L sin θ, x = L cos θ`; virtual work gives
`F = W |dh/dx| = W cot θ`, whose maximum over this positive increasing
angle range is at the starting pin angle. This is not a hydraulic design
or a load rating. M087 uses a 9.35 m underside and M090 a 10.24 m fixture
underside; clearances use a 1 m rail. The independent reader derives the
scalar expressions for all rows through interval trig, and the tests
separately compare numeric values to elementary calculations.

Dry browser, native script preview and moved-collider proof are separate
layers. No live editor, main #883 comparison, deploy, push or DCO sign-off
in this lane. Opus owns the same-geometry main comparison.
