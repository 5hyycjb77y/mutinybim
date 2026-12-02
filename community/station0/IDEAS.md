# Five good first ideas for Station 0

**Read** · These ideas come from the Station 0 study notes at `e1e119b7db0fde2ea46c9ec2dae76dde3b4d4891`. [MUTINY-IDEAS.md](https://github.com/5hyycjb77y/mutinybim/blob/e1e119b7db0fde2ea46c9ec2dae76dde3b4d4891/MUTINY-IDEAS.md)

## Audit the assembly behind a thermal face

- **Design · Idea** — Show the source model element, assembly layers and any fallback for each analytical face.
- **Ran · Why it matters** — The study found a roof present in the geometry whose analytical U-value had disappeared.
- **Design · One evening** — Pick the bay roof and add one audit entry that follows its face to the source roof and layer-set ID. Compare the entry with the existing envelope audit.
- **Read · Files** — [Station model][station], [boundary extractor][boundaries], [station audit][inspect].

## Turn a solved door sweep into a ventilation schedule

- **Design · Idea** — Expose usable clear area and height at each solved travel position so an opening event can drive the solver.
- **Ran · Why it matters** — The two mechanisms produced different openings during travel inside the same size frame.
- **Design · One evening** — Reproduce the closed, halfway and fully open rows for one mechanism. Add a small assertion that the exported rows preserve the solved half-open area and height.
- **Read · Files** — [Door sweep][doors], [motion solver][motion], [event schedule][events].

## Conserve shared face areas

- **Design · Idea** — Give adjoining rooms one common split of their overlapping analytical faces, with each piece assigned to its room and openings.
- **Ran · Why it matters** — The two-storey bay exposed a tall face paired with only half its area.
- **Design · One evening** — Use the existing tall-to-short surface regression fixture and add a small assertion that the split parts sum to the original area on both sides.
- **Read · Files** — [Boundary extractor][boundaries], [station thermal adapter][compile], [export regression tests][export-tests].

## Compare both airflow models for one door event

- **Design · Idea** — Put both model results side by side for the same opening schedule and show the assumptions that differ.
- **Ran · Why it matters** — The default bifold case produced markedly different minimum temperatures for the same area-time integral.
- **Design · One evening** — Write a small read-only comparison of the two baseline bifold records with minimum temperature, incremental gas and area-time in the same units.
- **Read · Files** — [Simple airflow cases][simulate], [pressure-network cases][afn], [airflow check][validation].

## Flag events shorter than the timestep

- **Design · Idea** — Show an event duration alongside the solver timestep and flag which transient results need a finer-step comparison.
- **Ran · Why it matters** — For the baseline bifold, changing the zone step moved the reported minimum by about 10.8 °C across the tested grids.
- **Design · One evening** — Add a diagnostic for the 90-second hold when the selected timestep is longer. Show its output for the existing one-, three- and ten-minute checks.
- **Read · Files** — [Event schedule][events], [case runner][simulate], [timestep comparison][validation].

[station]: ../../packages/bim-script/examples/station-0.ts
[boundaries]: ../../packages/bim-kernel/src/spaces/analytical-boundaries.ts
[inspect]: ../../scripts/maxx/inspect.ts
[doors]: ../../scripts/maxx/doors.ts
[motion]: ../../packages/bim-kernel/src/part-model/motion.ts
[events]: ../../scripts/maxx/events.py
[compile]: ../../scripts/maxx/compile.ts
[export-tests]: ../../packages/bim-pack-thermal/__tests__/polar-vortex-export.test.ts
[simulate]: ../../scripts/maxx/simulate.py
[afn]: ../../scripts/maxx/airflow_network.py
[validation]: ../../scripts/maxx/validation.py
