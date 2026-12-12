# 519 Chester · Furnish

Base `69ed537df38af78335fc1ba93cc614bd654e9756`. Each line gives the previous checkpoint because the current SHA is assigned after commit. Release logs map local SHAs to fork SHAs and trees.

## Done and verified

1. From base, built 42 adjustable designs from native-ready box and cylinder descriptions. Node geometry sweep passed on all pieces. Focused Jest passed both catalogue tests.
2. From fork `6c2ea935`, added wall-face snapping, a rotated rug grid and screen twist conversion. Five focused Jest tests passed including slits, both wall faces and rotation.
3. From fork `b829132c`, added independent plan checks for footprint, assumed aisle, chair pull-back, kitchen work zones, door swings and swept leaf bounds. Nine Jest tests passed, including a synthetic saved bookcase stroke and missing-evidence controls.
4. From fork `bda88c7f`, added model-backed parts, dimensions and schedule totals. All 42 designs placed in the synthetic room. Fixed empty outlines, uncertain swings, duplicated leaves and rug-edge snapping exposed by review. All 17 focused Jest cases including the four review regressions passed. The private house accepted six trial placements and undo round trips, including the TV after increasing its assumed wall stand-off to 38 mm.
5. From fork `75e8aaa7`, read door arcs from the architecture pack, retained session-only travel from Bookcases and used authored kitchen fronts. Passed 24 focused tests including the original Bookcases controls. A private cross-check staged all four starter schemes through the furniture interface. All four have plan guidance failures, including baseline items.
6. From fork `0d8ac4e6`, added a reusable Three preview, warning overlays and a millimetre-to-imperial surface ruler. Three additional tests passed for sloped distances, theme paths and resource disposal.
7. From fork `9590742b`, connected the Pieces library, native plan and perspective controls, drag, twist, schedule print and surface ruler. The private bake passed its privacy check. Focused Jest passed 32 tests across nine suites. The gesture tests use viewer doubles and exercise native placements, both themes, two pointers, cancellation and undo. The earlier app typecheck passed.
8. From fork `8995461a`, added a thumbnail projected from the design solids. Library pieces follow finished floor and rug heights during a move. App typecheck and all 337 tests across 55 suites passed, including the four review controls. The real-house bake passed privacy. The private DOM trial exercised 14 tabs, native placement, undo, a modelled schedule count of 9 to 10 and back, two-surface measurement and print. The trial used simulated projection, hits and printing. Measured CPU geometry only on Node 24 with 1,000 synthetic obstacles and 120 warmed previews took 0.144 ms median and 0.886 ms at p95.

## Next

Ready for integration. The scheme hook uses the active design name and checks only the staged house. Recheck room guidance in Pieces after applying each scheme.

## Needs a human

Compare assumed dimensions to the pieces on site. Physical tablet touch and GPU performance still need device measurements.

Verify the phone layout at 375 px, physical two-finger interaction, tablet frame rate and actual printer output. The DOM trial used a simulated viewer and no GPU. No real browser screenshots were captured. Full repository Jest and typechecking were outside this app run.

Plan guidance uses conservative box envelopes and front walkways. Missing saved strokes and incomplete door data remain not proven. The fixed TV study assumes a mount, with no support verification. Check each study against site measurements before using it.
