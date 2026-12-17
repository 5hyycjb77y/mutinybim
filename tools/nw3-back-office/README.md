# The Back Office · Moves №191

A fully offline synthetic model vignette. From the pinned MutinyBIM checkout with dependencies already installed:

    node tools/nw3-back-office/build.mjs Back-Office-191.html
    node --import tsx tools/nw3-back-office/qa.mjs Back-Office-191-qa.json
    node --import tsx tools/nw3-back-office/native-qa.mjs Back-Office-191-native.json xcheck.json
    CHROMIUM_PATH=/path/to/chromium PLAYWRIGHT_PATH=/path/to/playwright/index.mjs       node tools/nw3-back-office/browser-qa.mjs Back-Office-191.html .

The fold slider shows phase only; wall setback changes the proof input and invalidates the old receipt until checked. The report from the independent reader is local and offline. The copied packet is exactly the JSON of the three independent-checked rigid board/shelf witnesses (full travel, flat pose, vertical pose). Analytical and declared rows are not embedded or promoted to continuous kernel witnesses.

## Checks and scene geometry

The top is exactly one rigid 1,600 × 800 × 25 mm board. Thirty-two touching slabs tile its local envelope for Tier. The scene uses the same board envelope with softened decorative edges. Its long-axis hinge lies at 720 mm and 5 mm below the underside of the flat board. The true flat clearance is 220 mm and vertical clearance is 255 mm: the brief quoted 225 / 250 mm from its nominal elevations. The rendered backing, shading, finish and legs are not extra proof bodies.

The native `checks.move` path takes the equivalent single board and a plain 2,200 × 250 × 30 mm shelf box, placed with bottom at 970 mm. It checks only the board and shelf. Name of the final report is `xcheck`; the matching JSON is suitable for Opus’s integration harness. A model slice with explicitly empty supplied link inventory is used. It does not run upstream #883 by itself. Native results and browser receipts must not be represented as the same algorithm or proof format.

| Preset | Wall gap | Scope and result |
| --- | ---: | --- |
| Original | 100 mm | Ends clear. Mid-turn overlap witnessed by Tier; not first contact. |
| Pull out 300 mm | 400 mm | Entire 0–90° against the shelf clears. |
| Near boundary | 176 mm | Interval depth limit; reader accepts a prefix only. Both parked poses clear. |

The analytical cross-check is an elementary plane rotation. The upper wall-side corner reaches the shelf underside when sin/cos terms give `0.4 sin θ + 0.03 cos θ = 0.25 m`, yielding 34.264672° (see exact JSON). At that angle it is strictly inside the shelf depth. A conservative horizontal separation bound is near 50.605236°, computed from the lower wall-side corner reaching the shelf edge; this need not equal the exact last contact. These calculations use the explicit part/pivot geometry, not the rough 2D brief estimates. They apply to the isolated square-edged rectangles, not resilient finishes or arbitrary shelf shapes.

## Catalogue recommendation (for Opus; no catalogue change here)

All ten non-stretch rows are already fully covered on round-26 stock. These are **toy-link recommendations**, which are separate from the existing proof census.

| Row | Basis in stock census | Scope in №191 / recommendation |
| --- | --- | --- |
| M282 | P with stop; no extra needs | 450 mm hard stop and 50 mm overlap, declared; link as a scoped guide study. |
| M283 | Chain + rolling | 550 mm extension vs 500 mm body, declared; link as a scoped clearance study. |
| M284 | Chain + synchronized gear + rolling | 50 mm front clearance and last-50-mm declared soft-close zone; link at scoped kinematics only. |
| M286 | Two-DOF chain/roll/cam | Declared request interlock plus weighted rigid-bank static longitudinal reserve. One drawer allowed; second rejected, or −60.3 mm static reserve in broken control. Link with static-only scope. |
| M287 | P–P–R planar staged chain | 40 mm bounding-radius panel clearance after slide; link at staged-envelope scope only. |
| M292 | Crossed hinge axes and Tier replay | Tea-table leaf and gate-leg illustrated in staged phases. Keep its existing proof; hold a new toy-proof link for its joint clearances. |
| M293 | Two-DOF chain/gear/roll | Equal opposed slides followed by folding in the fixed pocket; link at staged-envelope scope only. |
| M294 | Chain + rolling | Declared stock/travel gives 33.3% overlap; link as a scoped check. |
| M295 | Two-DOF serial chain/rolling | Exact fixed-axis tabletop-shelf catch and stock Moves cross-check; link №191. Caster travel and nesting are illustration. |
| M297 | Closed chain | Ideal equal scissor supports rendered. Spring sizing and load balance not proven; hold a new toy-proof link for this row. |

No stretch rows were scored. No actual ISO/BIFMA compliance, force rating, fabrication check or furniture release. Browser emulation is not a physical phone test.
