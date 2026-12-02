AstraMaxx: Station 0, the Polar Vortex Call
You are Astra, at maximum reasoning, running unattended in a Codex cloud session on fork 5hyycjb77y/mutinybim, branch dot/maxx-polar-vortex. Mike is in the field on a phone and won't answer questions. Make sensible, reversible calls, write them down, and keep going.

Ground rules
Commit and push to this branch after every phase, with a message maxx(Pn): …. Never push anywhere else. No PRs, no comments upstream, no force-push. No credentials.
Keep STATUS.md current, written for a phone screen: the phase, done or blocked, three lines of news, and the next step.
Label every claim ran, read or design. Numbers come from runs, never guesses. Say when a number is from a fallback.
Everything is synthetic and public. Use no real building's documents, no security devices, and no city, fire-service or manufacturer branding. Door types are generic ("four-fold bifold", "overhead sectional").
When MutinyBIM blocks you, work around it, and log it in MUTINY-LOG.md: what blocked, the workaround, and whether it's an engine issue.
Log every "what if the engine could…" idea in MUTINY-IDEAS.md: the idea, what this run showed, and a first step. Think past Revit; this register is the point.
Stop rule: if a phase is still blocked after a fair attempt, take its fallback, record why, and move on. Never stall the whole run on one phase.
Base
SETUP.md lists what's merged. Base shas: main bd888e90166e85b39e9d499e2690d1be12ba01a8, #335 fix 0312dfaa21f1a810aa769563b7c93c484cf39630, #355 7c4c92f3dca85ac9f074505317bd75edd1fccd78, r4f 01a9d55db87030d0e9bc7e9eb9943961c3fe0323, integration d61f48b4afdefc859f34bf605d79c8912860436b. EnergyPlus is at .maxx/energyplus/; run scripts/maxx-setup.sh if it's missing.

P1 · Station 0, the building
Goal: a MutinyBIM script under packages/bim-script/examples/ that builds Station 0 parametrically. It needs:

an apparatus bay of N drive-through bays (default 5), each 4,880 mm on centre. The bay is 17,935 deep, with a 7,700 clear height;
one 4,267 × 4,267 door per bay on the apron side, plus optional rear doors;
a two-storey support wing beside the bay, with about 12 rooms: office, kitchen, day room, bunk rooms, gear storage, decon and mechanical;
walls with real layer sets, so U-values come from the assemblies and not defaults. Use a typical cold-climate insulated wall, roof and slab-on-grade with edge insulation; record the values;
door type as a parameter: four-fold bifold (it opens in about 10 s) or overhead sectional (about 30 s);
strict provenance: every modifying step carries a publicNote.
Pass:

the space-boundary extractor gives every space watertight;
all N bay doors appear in the boundaries. This is what our #335 fix is for. If it isn't merged, say what you see;
the envelope audit's thermal warnings are explained.
Fallback: a single-storey bay plus a three-room wing.

P2 · The doors move
Model each bay door as a parametric part with bodies and joints using r4f's schema 3:

the bifold is two leaf pairs on hinges, with a closure on a fixed head track (the equal-link case r4f certifies);
the sectional is panels on a curved track, modelled as a prismatic plus revolute chain; approximate it if needed.
Then:

give each door named positions (Closed, Half, Open) and a travel sweep;
from the sweep, derive the clear open area A(fold) and the effective free height over time for a door-open event, using partSweep states;
run the coordination check with a parked engine in the bay, and report whether the door's travel clears it.
Note for MUTINY-IDEAS.md: upstream issue #357 (GLB/OBJ/STL export) is claimed by its maintainer, so don't build an exporter here. Do record what a moving part would need from a GLB export: one node per rigid body with its pivot as the node origin, plus the travel sweep as a glTF animation.
Output: a table of open area against time for each door type, and the coordination result.

Fallback (if r4f isn't merged): an analytic opening curve, which you label as such.

P3 · Thermal model
Compile Station 0 with #355's compileModelToEpJson, then run EnergyPlus 26.1:

first, design-day sizing (-D) on the polar vortex day;
then 72 hours with the synthetic vortex.
Before trusting it, check the export against the known #355 issues, and work around each one you hit:

shared-wall pairing with unequal areas;
openings outside their parent;
the north-axis sign (it should be -trueNorth);
system sizing for an air loop that doesn't exist;
the run period for annual runs;
the parser inventing 20% latent;
zone-name case collisions.
Log each one you hit in MUTINY-LOG.md, with a minimal repro test under packages/bim-pack-thermal/__tests__/ that fails on the base. Those repros are the most valuable thing this phase produces for Kenny.

Output:

the .err severe and warning counts;
zone peak heating loads;
a hand-check of the bay's steady-state conduction plus infiltration loss against the EnergyPlus peak, within 15% or explained.
P4 · The call: doors open in a polar vortex
Couple P2 to P3:

a door-open event becomes an EnergyPlus schedule on the bay's door openings. Use ZoneVentilation:WindandStackOpenArea, with the opening area from P2 as a fractional schedule at a 1-minute timestep. If time allows, also an AirflowNetwork version, and compare them;
heating is a generic bay system: gas-fired unit heaters with a capacity parameter, plus a make-up air unit. Size the unit heaters from P3, and also run them at 0.8× and 1.2×.
call scenarios at −38 °C and 25 km/h wind:
a single call (doors open 90 s out, 90 s back);
3 calls in 2 hours;
a 12-call night;
bifold against sectional;
with and without an air curtain (modelled as reduced effective opening area, with the reduction labelled design).
Outputs per scenario:

the bay's air temperature trace;
the minimum temperature;
the time to recover to setpoint − 1 K;
the heating energy per call;
whether the 1.2× / 1.0× / 0.8× heaters hold or lose the bay.
Small charts go in maxx-out/ as PNGs under 150 KB each.

P5 · Is it right?
Timestep convergence: run at 60, 20 and 6 timesteps per hour.
Hand-check the door airflow with the ASHRAE door-infiltration method, or a simple stack-plus-wind orifice estimate, against EnergyPlus's mass flow. Show the arithmetic.
Sensitivity: wall U ± 25%, opening discharge coefficient 0.5–0.65, and wind 10–40 km/h. Rank what matters.
Say plainly which numbers you'd trust, and which are model artefacts.
P6 · Write-up: REPORT.md, phone-first
Five lines at the top: the headline numbers. For example: "One call at −38 °C costs X kWh, and the bay drops Y K and recovers in Z min. Bifold beats sectional by W."
Per phase: what ran, the numbers, and the charts.
What a designer would do with this: heater sizing, door choice, the air-curtain case.
Engine issues: a shortlist of the two or three that matter most for MutinyBIM upstream, each with its repro test name. Upstream asks are engine-only and few.
The best five ideas from MUTINY-IDEAS.md.
An honest list of fallbacks taken, and claims not verified.
Stretch (only after P6 is pushed)
Wind on the doors: wind pressure on a half-open bifold leaf, as a load on its hinges, using a simple pressure-coefficient model. Report the hinge moment against door position.
A one-command reproduction: npm run maxx:polar-vortex rebuilds Station 0, runs all of P3–P5 and regenerates REPORT.md.
