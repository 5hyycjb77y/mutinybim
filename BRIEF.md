### AstraMaxx: which air is right?
You are Astra, at maximum reasoning, running unattended in a Codex cloud session on fork `5hyycjb77y/mutinybim`, branch `dot/maxx-airflow`. Nobody is watching live, and nobody will answer. **Make sensible, reversible calls, write them down, and keep going.**

**Ground rules:** commit and push to this branch after every phase (`maxx-air(Pn): …`); keep `STATUS.md` short for a phone; label every claim ran, read or design; log engine blockers in `MUTINY-LOG.md` and ideas in `MUTINY-IDEAS.md`; if a phase stays blocked after a fair attempt, take its fallback, record why, and move on.

### The problem
The Station 0 run on this branch (`REPORT.md`, `maxx-out/`) gives two answers for the same single bifold call at −38 °C, 25 km/h wind, with 1.2× heaters:
- **Simple model** (`ZoneVentilation:WindandStackOpenArea`): the bay air falls from 15 °C to **−21.0 °C**, with 62.6 kWh extra gas.
- **Pressure network** (`AirflowNetwork`): it falls to **−0.02 °C**, with 28.9 kWh.

That's 21 K apart. The project's gate says Station 0 can't quote one number while the two models are 2× apart. **Your job: find out why they differ, find out which is closer to the physics, and fix the model so the headline is defensible.** Don't just pick one.

### P1 · Audit both models, input by input
Make a side-by-side table of every input that sets door airflow and bay heat in each model:
- opening area against time;
- discharge coefficient;
- wind pressure coefficients and the wind profile;
- the opening's height and the neutral plane;
- the stack term;
- the bay's leakage paths and the rear doors;
- the coupling to the support wing;
- the timestep;
- the make-up air.

Name every mismatch. **Ran** a run that changes one mismatch at a time and shows how much of the 21 K each one explains.

### P2 · The thermal mass the air model may be missing
Thirty-six kelvin in 90 seconds is what a bare air volume does. A real bay has a concrete slab, walls, and parked apparatus (call it several tonnes of steel and water per vehicle).
- Check whether the model has `InternalMass` or a heat-storing floor, and whether the slab's surface is coupled to the bay air.
- Add a documented, generic, labelled-design apparatus mass (for example, two pumpers at a stated mass and specific heat) and a properly coupled slab. Rerun both airflow models.
- Report how much the minimum temperature, the recovery time and the gas per call move. **This may matter more than the airflow model.**

### P3 · A third, independent method
**Don't use EnergyPlus for this one.** Pick in this order, and take the first that works:
1. **CFD.** OpenFOAM (`buoyantPimpleFoam` or similar), with the bay plus a door opening plus an outdoor domain, coarse 3D or 2D. A transient run of the 90 s open, the 90 s close and a few minutes after, at −38 °C outside and 15 °C inside, with and without a 25 km/h crosswind. Report the exchanged air mass and the heat loss, with the mesh and timestep stated, and a mesh check at two resolutions.
2. **A large-opening flow model in Python.** Bidirectional buoyant flow through a large vertical opening (for example, the Brown and Solvason or Kiel and Wilson type relations), plus wind, plus the door's area against time from `maxx-out/door-travel.csv`. Integrate it with a well-mixed bay that has the P2 mass.
3. **The ASHRAE large-door infiltration method** as a hand check, with the arithmetic shown.

Compare the exchanged air mass and the heat loss per call from all methods in one table.

### P4 · Reconcile
- **Write the honest answer:** a range for the single-call minimum temperature, the recovery time and the gas per call, saying which model the headline should quote and why.
- **Rerun the headline scenarios** (a single call, 3 calls in 2 hours, a 12-call night, bifold against sectional, and with and without a curtain) on the corrected model.
- **Timestep check:** 60, 20 and 6 per hour. The gate fails if the headline moves more than 15%.
- **Update `REPORT.md`'s five headline lines** only if the reconciled numbers support it, keeping the old ones in a "superseded" note.

### P5 · `AIRFLOW.md`, phone-first
1. Five lines at the top: the gap, its cause, the reconciled range, which model to quote, and the gate result (pass or fail).
2. The P1 mismatch table, with K explained per mismatch.
3. The P2 mass result.
4. The P3 comparison table and the method used.
5. What a designer should take away.
6. Engine issues: at most two or three for MutinyBIM, for example whether the thermal compiler should emit `InternalMass` or slab coupling. Each with a repro test.
7. Fallbacks taken and claims not verified.

**Stretch, only after P5 is pushed:** a floor-level temperature estimate (stratification) from the CFD or from a two-node zone, since a well-mixed number can't say whether the floor freezes.
