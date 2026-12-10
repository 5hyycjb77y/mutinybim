# bim-pack-door-detailer

An unofficial, opt-in add-on for MutinyBIM. It wires an Openings hardware set into a modelled electrified opening,
then checks every reachable state of that opening: power loss, fire alarm, card, inside exit, timers. If a wiring
choice breaks a property, lint names the property and gives the shortest sequence of events that breaks it.

Every example and test uses made-up openings. The output is design intent only, never an approval.

- It needs the Openings add-on (`requires: openings ^0.8.0`). It reads the Openings door field
  `openings.hardware_set` and the hardware-set record, and never edits either.
- It is built only through the add-on contract: one catalog record type, two lint rules and one read
  (`door_detailer.showcase_commands`: three made-up doors a Showcase host adds when the add-on is opted in: DD-1 breaks
  `AuthorizedRelease`, DD-3 raises a false forced-door alarm, DD-2 is the same opening wired as designed).

## Licence and provenance

Apache-2.0 (see LICENSE).

- The four TLA+ modules in `formal/parts/`, the five original STR-1 configs (`design.cfg` and the four fault configs)
  and the expected verdicts in `cases.json` are ported from the author's private door detailer, an earlier project. Its
  owner owns that code and its TLA+ parts, and on 3 Dec 2026 stated that they license them under Apache-2.0. Every
  commit that adds them carries a Developer Certificate of Origin (DCO) `Signed-off-by` line.
- Porting replaced maker names, model numbers, document ids and bench references with generic role words. The behaviour,
  every non-comment TLA+ line and every config value are unchanged. Nothing else came from that project: no
  bibliography, receipt, bill of materials, generated sequence or graph. `formal/README.md` has the detail.
- Everything else was written or produced in this package: `unequal-timers.cfg`, the witness lengths, graph sizes and
  unequal-timer row added to `cases.json`, the TypeScript explorer and port, the rules, the check script, the tests, and
  TLC's receipt, graphs and logs from this package's own run.

## Step 1: STR-1

STR-1 has a fail-secure strike in the frame, mechanical egress from inside, and a single-door controller with an
exit-request (REX) input.

A door is checked when its hardware set has a detailing record (`door_detailer.detailing`, keyed by the set's id,
exactly as saved). The fields come from two places:

| STR-1 constant | Comes from |
| --- | --- |
| `StrikeFailSecure` | Openings set `electrifiedLock` (`fail_secure`, otherwise fail-safe) |
| `ElectrifiedInside` | Openings set `egressSide` (`held_when_locked`) |
| `WrongRexInput` | detailing `exitSwitchInput` (`other_input`) |
| `OutsideToRex` | detailing `outsidePlate` (`exit_request_input`) |
| `StrikeTime`, `EntryWindow`, `ExitUnlock` | detailing `strikeTimeTicks`, `entryWindowTicks`, `exitUnlockTicks` (1 to 20 ticks of 0.5 s; absent: 4, 2, 4) |

Rules:

- `door_detailer.egress_model` (error): the opening breaks one of design.cfg's properties. The finding names the
  property with the shortest counterexample, and counts any others. For example, `D-1: STR-1 model fails
  AuthorizedRelease (strike released without a card or inside exit) in 2 steps: outside plate, controller releases
  strike; set HW-1.`
- `door_detailer.model_not_checked` (warning): the set has a detailing, but STR-1 can't be applied, so nothing was
  checked. The reasons are: no electrified lock, no latch, a powered operator, a lock that needs more than the lever,
  a pair, an operation STR-1 doesn't model, an unreadable stored operation, an unreadable detailing, or a detailing
  saved under another spelling of the set's id (`hw-1` for `HW-1`: reported with both ids, never attached). It also
  flags a detailing record whose id names no saved set: renaming a set moves its doors but not its detailing, so the
  finding sits on the orphaned record until it is saved under the set's new id.

`checkDoor` returns the full verdict, including every broken property and its states step by step, for a later viewer
that replays the counterexample on the leaf.

## Why the lint result can be trusted, and how far

1. The TLA+ model in `formal/` is the authority. TLC checks it (see `formal/README.md`).
2. TLC dumps the complete state graph for every configuration in `formal/openings/STR-1/`: the design, the four
   faults, and an unequal-timer case. The graphs are committed in canonical form, with TLC's receipt and logs.
3. `src/models/str1.ts` is a literal port of that model, and `src/explore.ts` explores it breadth-first.
4. A mandatory test requires the port's complete graph to be byte-identical to TLC's for all six configurations. It
   also requires each fault to reproduce TLC's exact property and counterexample, state for state. Without TLC's
   graphs and receipt the tests fail; there is no counts-only fallback.
5. The rule runs the port. It never runs Java, and a stale port fails the test.

The limits:

- The evidence covers those six settings of the constants. The rule accepts any timers from 1 to 20 ticks, and for
  other combinations the port is a literal transcription that TLC hasn't checked. The unequal-timer case (strike 8,
  entry window 3, exit unlock 6) exists because the 4/2/4 settings never reach the step where an exit request arrives
  while a longer strike timer is running.
- Counts alone are not evidence. A test keeps two wrong ports whose counts all match and which only the graph
  comparison rejects: FireOn and FireOff named the other way round, and an exit that drops a longer strike timer.
- The explorer checks deadlock only when asked. The case tests ask, as TLC does by default, and no STR-1
  configuration has a state without a successor.

## Scope guard

The detailer's parts include electronic door control: the controller, its exit-request input and a forced-door
observer. Its fault stories describe ways a door fails to lock or fails open. On a synthetic opening they teach design
review. Bound to a real building's door schedule, they would become a list of that building's weak points. So every
fixture and example here uses made-up openings, and nothing in the package names a real door, building or product.
