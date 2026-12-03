# co-motion/1: two movers on one clock, with a between-sample certificate

Lane-local (branch `claude/choreo-public`, cut from r5-slim `10520bd`). Not exported from the package. Every number below is
labelled **read**, **ASSUMED** or **design**.

## What it checks

A door (a schema 3 part driven by one parameter, `fold_q`) and a truck (a schema 3 part on one prismatic joint,
driven by `slide`, millimetres) move on one shared clock `t_0 < t_1 < … < t_n` (seconds). Fixed obstacles (the head)
stay put. For every clock step `k = [t_k, t_{k+1}]` the engine answers one of:

| status          | meaning |
|-----------------|---------|
| `certified`     | every door body and every fixed obstacle is at least the clearance `c` from every truck body at **every instant** of the step (the bound below). |
| `unproven`      | clear at both samples, but the bound can't show the instants between are clear. Never read as clear. |
| `sampled-clash` | a sample itself is closer than `c` (or overlapping). |
| `sampled-only`  | a precondition failed, so the bound does not apply at all; only the sampled gaps are reported, with the reason. |

"Certified clear" means this kernel's own between-sample bound, door against truck (and head against truck), nothing
more. It does **not** cover the door's own leaves against each other: the r4f/r5-slim receipts still flag the proxy's
West and East fold leaves as possibly passing through each other between tested states (read).

### What the guarantee is about (read this before quoting a margin)

The certificate is about the **Float32-posed proxy geometry**: the convex pieces the kernel draws for the movers'
declared definitions, posed with `Math.fround` exactly as the lint poses them. It is **not** a statement about ideal
solids, and not about the physical door and truck.

- **Rounding.** A stationary pose is charged no motion term, so an ideal gap a hair under `c` can round to `c` and pass
  (second independent review: an ideal 149.99998 mm posed as 150 mm). At the ±131072 mm pose limit the rounding is
  at most about 0.05 mm per moving body (same review): far below any margin quoted here, but not charged.
- **The proxy.** Every size not read from a drawing is ASSUMED (`truck.ts`, the fourfold proxy). A certificate for an
  envelope smaller than the real truck says nothing about the real truck.
- **Tolerances are not in it.** Hold angle, leaf thickness, mirror placement and the truck's line are nominal. At the
  77° hold the proxy's inward fold corner moves about 36 mm per degree, so a 0.05° hold error costs about 1.8 mm, and
  a mirror 2 mm proud of its box costs 2 mm (same review, closed form). A margin in millimetres is a margin in the nominal
  model, never a physical tolerance.
- **A replay isn't an oracle.** A dense replay through `exactGapsAt` uses the same pieces and the same posing, so it
  checks the bound, not the geometry.

### The clock

A clock is at least two times, every one finite, strictly increasing. `certifyTimeline` checks the whole clock before
it judges any step and throws otherwise (a bad time after a failing step is still caught under
`stopAtFirstFailure`); `certifyStep` throws unless `t0 < t1` with both finite. An empty or one-time clock used to come
back `certified` without reading any geometry (second independent review; red test "rejects a zero-interval clock even when
its only pose collides").

## The rule (design; the preflight's corrected rule, built exactly)

For each step, door body `L` and truck body `B`:

- `G_s` (s ∈ {k, k+1}) is the lint-style lower bound on the distance between `L` and `B` **posed at the same instant**
  `t_s`: `max(aabbGap, distance(piece, target, true))` over their convex pieces (`geometry/convex.ts`), the pieces
  posed exactly as the lint poses them (Float32 in the part frame).
- `M_L = missedByBody[L] + 2·roundoff_L` (0 when `L` doesn't move in the step), where `missedByBody` comes from
  `partSweep` run on **this step's two door states only** (`from: q_k, to: q_{k+1}, steps: 1`), so the bound always
  belongs to the clock in use. It is a half-step bound (motion.ts:176-180, read). `roundoff` is the lint's own
  formula (bim-lint motion.ts:401-404, read).
- `m_B = missedByBody[B] + 2·roundoff_B` from the truck's own one-step `partSweep` (it is `|Δslide|/2` plus the
  kernel's rounding terms).

Two sound forms; a pair is clear when **either** holds:

- **scalar:** `min(G_k, G_{k+1}) − (M_L + m_B) ≥ c`. Both ends, always.
- **hull** (the truck only translates and each truck piece is convex): `H_B` = the hull of `B`'s pieces at `t_k`
  and `t_{k+1}`; `min over s of dist_lower(L at t_s, H_B) − M_L − 2·roundoff_B ≥ c`. The hull holds every place the
  truck passes in the step, so no slide is charged (the brief's form plus the truck's rounding, which the lint
  charges every moving body).

Fixed obstacle `F` against truck body `B`: the same, with `M_F = 0`.

`≥`, as the lint uses (bim-lint motion.ts:554). The step is `certified` when every pair is clear.

### Preconditions (any failure makes the step `sampled-only`, with the reason)

1. The door's one-step sweep is certified (`partSweep(...).uncertified` absent) and not refused. FF300 fails here:
   its reason is the kernel's own string (closure "West trolley in its head track" …).
2. The truck's one-step sweep is certified and not refused (its slide is affine: `{ param: "slide", scale: -1 }`).
3. No profile break falls strictly inside the step. Every start, stop, hold, reversal and truck start is a profile
   break; the clock builder inserts every break as a sample, and a clock that omits one gets `sampled-only` for the
   step that hides it. Between breaks each profile is monotone (door: piecewise linear in t; truck: rest, constant
   acceleration from rest, then constant speed, never reversing).
4. Door and truck are posed at the same instants (one clock; asserted).
5. No joint turns more than 90° in a step (`partSweep` refuses such a step; refusal is precondition 1).
6. Transforms are rigid (the scene is in the door's frame). The hull form is used only for a truck body whose rotation
   is the same at both ends of the step and whose revolute joints keep their values: the hull of two poses holds the
   poses between them only for a translation. A turning truck gets the scalar form alone (found by the independent
   review, 2 Dec; red test "never uses the hull form for a truck that turns").
7. Neither mover's driving parameter sets a drawn shape (`modelShapeParams`). Rest solids are drawn once, at the
   parameter's zero, and posed by the sweep's transforms; a parameter that also reshapes the part makes every step
   `sampled-only` (found by the independent review, 2 Dec).

### Why both ends (design, from the preflight's proof)

For a door point `x` and a truck point `y` in the step: `|x(t) − y(t)| ≥ |x_s − y_s| − a_s − b_s` for each sample
`s`, and `a_k + a_{k+1} ≤ path_D`, `b_k + b_{k+1} ≤ path_T` (needs monotone joints, precondition 3). Averaging the two
ends: `|x(t) − y(t)| ≥ min(G_k, G_{k+1}) − (path_D + path_T)/2`. A half-step bound paired with one end only is
unsound; the looser one-end form `G_k − 2(M_L + m_B) ≥ c` is sound but not used.

For the hull form: `y(t)` lies on the segment between its two sampled places, inside `H_B`; the door point is within
`M_L` of its nearer sample `s`, so `|x(t) − y(t)| ≥ dist(L_s, H_B) − M_L` for that `s`, and the minimum over both
`s` covers whichever is nearer.

### The truck leaves the scene at its exit (design; found by the first run)

A cruising truck passes the kernel's ±131072 mm pose limit about 50 s after it rolls, and every later step became
`sampled-only` (ran, earliest-roll run 2 Dec: no timing with a late close certified, under either rule). So the truck
profile takes the staging's `exitSlideMm` (its rear past the head's exterior face by the clearance plus a metre) and
holds there; the exit is a profile break. Steps after the exit check the closing door against the truck parked at
its exit. The real truck is farther: it only moves in −y, and when one plane `y = y0` has the whole truck on one
side and every door pose (its full swept bounds) and the head on the other, each point pair's distance grows as the
truck moves on (`|Δxz|² + (Δy − t)²` with `Δy < 0`), so the least gap only grows. That plane is checked per run
(the runner's `exitSeparation`), not assumed.

**A departure result is incomplete without its `exitSeparation` receipt** (second independent review). Steps after the exit
certify the door against the truck parked at its exit, not the truck driving on. Without the separating plane the
extension fails: an obstacle farther out (a bollard, a second head) that the parked truck clears can be hit by the
truck that keeps going. This library doesn't compute the plane; the runner does, refuses to write results when it
fails, and records it in the run's meta. Never quote a departure result without it.

## Inputs are snapshots (a precondition on reuse)

Rest geometry is cached per `Mover` object, one-step sweeps by the driver's endpoints, posed pieces by the driver's
value, and the search memoizes by choreography. None of those keys sees a change to a mover's definition or to its
non-driving values, so **movers and scenes must be immutable snapshots**: after any edit, build a fresh `Mover`, scene
and `SearchContext`; never change `def` or `values` in place. TypeScript's `readonly` doesn't stop a change through
another alias (second independent review: change a non-driving height on the same values object and the old gap is reused).
The runner builds every object fresh once per run.

## Receipts

Every `StepResult`, `TimelineResult` and search `Evaluation` carries `rule`:
`{ id: "co-motion/1", mutant, boundScale, from, reviewed }`, where `from` says whether each came from an option, the
environment or the default, and `ruleReceipt(options)` gives the same for a run's meta. **Only a result with
`rule.reviewed` true (no mutant, bound scale 1) is a certificate**; anything else is a mutation control. An unknown
mutant, an unreadable `reuse-bound`, or a bound scale that isn't a finite number above 0 throws: a silent fallback to
the reviewed rule would report a mutant as surviving when it never ran. The runner also refuses to start with either
variable set.

A departure is quoted with three receipts: the rule, the `exitSeparation` plane, and the limiting step (its
`marginMm`, pair and form, scalar or hull). The least sampled gap is not the certified margin: the margin subtracts the
motion and rounding bounds and may be smaller.

## Mutation hooks (for the hostile check only)

`CHOREO_MUTANT` (environment) selects a deliberately wrong rule so the suite can be shown to catch it:
`samples-only`, `one-end`, `reuse-bound:<mm>`, `no-door-term`, `no-truck-term`, `strict-gt`, `no-breaks`.
`CHOREO_BOUND_SCALE` multiplies every subtracted bound (0.99 is the 1 % shrink). Both default to the correct rule, and
every result records which rule it ran (Receipts).

The 1 % shrink has two tests. "sensitivity: sits 0.5 % of its bound short" calibrates against the implementation's own
bound on a fixture that is clear in fact (by about 40 mm), so it shows sensitivity, not a hidden collision (second
independent review). "a 1% bound shrink can hide a physical mid-arc collision" is the witness: a tip on a 100 m radius
swings 30° in one step past a post at 15°, both samples about 26 m clear and the tip through the post mid-arc. The
kernel's door bound for the step is 26,180.2 mm, so the reviewed rule's margin is −227.4 mm (`unproven`); at 0.99 it is
+34.4 mm and the step certifies (ran, 3 Dec). Under `CHOREO_BOUND_SCALE=0.99` the suite goes red at that assertion.
