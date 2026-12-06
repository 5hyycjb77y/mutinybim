# bim-pack-door-detailer

An unofficial, opt-in add-on for MutinyBIM. It wires an Openings hardware set into a modelled electrified opening,
then checks every reachable state of that opening: power loss, fire alarm, card, inside exit, timers. If a wiring
choice breaks a property, lint names the property and gives the shortest sequence of events that breaks it.

Every example and test uses made-up openings. The output is design intent only, never an approval.

- It needs the Openings add-on (`requires: openings ^0.2.0`). It reads the Openings door field
  `openings.hardware_set` and the hardware-set record, and never edits either.
- It is built only through the add-on contract: one catalog record type and three lint rules.

## Licence and provenance

Apache-2.0 (see LICENSE).

- The TLA+ modules in `formal/parts/`, the original configs of STR-1, MOR-1, STA-1, CLS-1 and MAG-1 (every cfg except
  `unequal-timers.cfg`) and the expected verdicts in their `cases.json` files are ported from the author's private door
  detailer, an earlier project. Its owner owns that code and its TLA+ parts, and on 3 Dec 2026 stated that they license
  them under Apache-2.0. Every commit that adds them carries a Developer Certificate of Origin (DCO) `Signed-off-by`
  line.
- Porting replaced maker names, model numbers, document ids and bench references with generic role words. The behaviour,
  every non-comment TLA+ line and every config value are unchanged. Nothing else came from that project: no
  bibliography, receipt, bill of materials, generated sequence or graph. `formal/README.md` has the detail.
- Everything else was written or produced in this package: the `unequal-timers.cfg` files, the witness lengths, graph
  sizes and unequal-timer rows added to the `cases.json` files, the TypeScript explorer and ports, the rules, the check
  script, the tests, and TLC's receipts, graphs and logs from this package's own runs.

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
  a pair, an operation STR-1 doesn't model, or an unreadable detailing.

`checkDoor` returns the full verdict, including every broken property and its states step by step, for a later viewer
that replays the counterexample on the leaf.

## Step 2: MOR-1, STA-1 and CLS-1

Three openings with an electrified mortise in the leaf, powered through a power transfer (EPT):

- MOR-1: a fail-secure (EU) mortise. The outside lever unlocks on a card or an honoured exit; the inside lever is free.
- STA-1: a fail-safe (EL) mortise on a stair door. A fire alarm or a power loss unlocks the stair side, so people in
  the stair can get back onto the floor (re-entry).
- CLS-1: a fail-secure mortise with an inside lockdown button. A lockdown holds the outside lever locked against cards
  and exit switches, survives a power cycle, and ends only on an authorised reset.

The detailing's `opening` field picks the model. Each opening reads only its own fields; a field it doesn't read makes
the door `model_not_checked`, never a silent pass.

| Constant | Comes from |
| --- | --- |
| `BothLevers` (all three) | Openings set `egressSide` (`held_when_locked`: a function that controls the inside lever too) |
| `WrongRexInput` (MOR-1) | detailing `exitSwitchInput` (`other_input`) |
| `WrongFailSecure` (STA-1) | Openings set `electrifiedLock` (`fail_secure` on a stair door) |
| `FireWrongSide` (STA-1) | detailing `fireRelayCuts` (`controller_input`; absent: `lock_power`) |
| `RexUnlocks` (CLS-1) | detailing `exitSwitchInput` (`exit_request_input`: on CLS-1 the right input is a monitor-only one) |
| `IgnoreLockdown` (CLS-1) | detailing `cardDuringLockdown` (`granted`; absent: `refused`) |
| `RestartClearsLockdown` (CLS-1) | detailing `lockdownAfterRestart` (`cleared`; absent: `kept`) |
| `AllowEPTBreak` (MOR-1, STA-1) | always FALSE in the rules (see below) |
| the three timers | as for STR-1 |

A mortise opening is not checked when the set has no electrified lock or no latch, has a powered operator or a lock
that needs more than the lever, or when the detailing has an outside plate or `powerTransfer: none`. MOR-1 and CLS-1
also need a fail-secure lock, and STA-1 models the inside switch on the exit-request input only.

An open EPT conductor is a hardware fault, not a wiring choice, so the rules never explore it. Its cases are checked in
`formal/openings/`: on MOR-1 it leaves the outside lever locked after a card (`ept-open`), and the supporting
`egress-with-ept-fault` case shows that free egress, fire egress and fail-secure power loss all survive it. On STA-1 an
open conductor unlocks the stair side at rest.

Rules for these openings:

- `door_detailer.egress_model` (error) reports every broken property except STA-1's re-entry, for example `D-1: CLS-1
  model fails LockdownBlocksElectricalEntry (outside lever unlocked in lockdown) in 2 steps: lockdown, card; set HW-1.`
- `door_detailer.fire_reentry` (error), STA-1 only: the stair side stays locked in a fire alarm (`FireReentry`) or with
  power off (`PowerLossReentry`). It is its own claim because re-entry is a different duty from free egress, and one
  stair door can carry both findings.

## Step 3: MAG-1

MAG-1 is a fail-safe mag lock on the frame. Four parts make its release paths: a PIR exit sensor whose relay holds
for a set time after a detection (`RexSensor`), a timed exit button whose own normally closed contact breaks lock
power (`TimedExitButton`), a latching fire alarm relay (`FireAlarmRelay`) and the mag lock (`MagLock`). There are
two supplies, main and standby battery, and the sensor has its own feed. As designed, the sensor and the button each
break the lock's final DC directly, the fire relay cuts main and standby and stays latched until a deliberate reset,
and loss of both supplies releases the lock. A card releases it through the controller's lock relay.

| MAG-1 constant | Comes from |
| --- | --- |
| (the lock itself) | Openings set `electrifiedLock: fail_safe` and `egressSide: held_when_locked` (anything else: model_not_checked) |
| `RexWrongInput` | detailing `exitSwitchInput` (`lock_power` is the design; `other_input`, an indication input, is the fault) |
| `ButtonBypassed` | detailing `pushButtonCuts` (`controller_input`; absent: `lock_power`) |
| `FireWrongSide` | detailing `fireRelayCuts` (`main_supply_only`: cut before the standby join; absent: `lock_power`) |
| `RexFailSafe` | detailing `sensorRelayMode` (`fail_secure` is the fault; absent: `fail_safe`) |
| `GrantTicks` | detailing `strikeTimeTicks` (1 to 4 ticks for MAG-1; absent: 2) |
| `RexTicks` | detailing `sensorHoldTicks` (1 to 4; absent: 2) |
| `PushTicks` | detailing `pushButtonHoldTicks` (1 to 60; absent: 60, a 30 s hold) |

MAG-1 is not checked when the set has a powered operator or a lock that needs more than one operation, or when the
detailing has an outside plate, puts the sensor on a controller's exit-request input, wires the fire relay to a
controller input, or sets a card grant over 4 ticks. `entryWindowTicks`, `exitUnlockTicks` and the mortise and lockdown
fields don't apply to MAG-1, and MAG-1's own fields don't apply to the other openings. `exitSwitchInput: lock_power`
is refused by the other openings, and `fireRelayCuts: main_supply_only` by STA-1.

`door_detailer.egress_model` reports MAG-1's broken properties, for example `D-1: MAG-1 model fails FireRelease (mag
lock stays powered in a fire alarm) in 1 step: fire alarm; set HW-1.`

**Openings' `openings.egress_held_fail_safe` warning.** Openings warns on an exit door whose fail-safe lock holds the
egress side, "until release paths are modelled". MAG-1 models them. As designed, it clears the warning's premise: in
every one of the 35,184 reachable states a closed door either has its lock released or is one detection away from it,
and the button frees the door from inside in every state. With the exit button wired only to a controller input, it
confirms the warning as an error (`FreeEgress` fails in the starting state). With the sensor on an indication input, a
detection no longer frees the door, but the button still does. Openings' rule is unchanged: the warning still shows on
the door, and the detailer's silence or error beside it is the answer. Design intent only, not an approval.

MAG-1 is the largest opening so far: 35,184 states as designed (about 0.3 s to explore and check on a laptop), and at
most 79,104 at the largest timers the mapping passes. A verdict is computed once per set of constants and cached, but
the first one can take longer than one edit's lint budget; the kernel then skips that lint block, never the save.

## Why the lint result can be trusted, and how far

1. The TLA+ model in `formal/` is the authority. TLC checks it (see `formal/README.md`).
2. TLC dumps the complete state graph for every configuration of an opening, and the graphs are committed in
   canonical form with TLC's receipt and logs. STR-1's six (the design, the four faults, and an unequal-timer case)
   come from the P8 round. MOR-1's, STA-1's and CLS-1's 17 come from the step 2 run: TLC 2.19 (the pinned v1.7.4 jar)
   on a Colab CPU runtime, 4 Dec 2026. A graph over 512 KiB is pinned in the receipt by the SHA-256 of TLC's canonical
   JSON and its repeated-edge list instead of being committed (MAG-1's are 1.3 to 6.4 MB). **MAG-1's TLC run is
   pending** (`formal/openings/MAG-1/graph/PENDING-TLC.md`): until it lands, its gate is a todo in the test output and
   MAG-1 stands on its port, its cases' verdicts, witness lengths and counts.
3. `src/models/` holds a literal port of each model, and `src/explore.ts` explores it breadth-first.
4. A mandatory test requires the port's complete graph to be byte-identical to TLC's for every configuration of
   every opening. It also requires each fault to reproduce TLC's exact property and counterexample, state for state.
   Without TLC's graphs and receipt the tests fail; there is no counts-only fallback.
5. The rule runs the port. It never runs Java, and a stale port fails the test.

The limits:

- The evidence covers the committed settings of the constants, six for STR-1. The rule accepts any timers from 1 to
  20 ticks, and for other combinations the port is a literal transcription that TLC hasn't checked. The unequal-timer
  case (strike 8, entry window 3, exit unlock 6), added here for STR-1, MOR-1 and STA-1, exists because the 4/2/4
  settings never reach the step where an exit request arrives while a longer strike timer is running. CLS-1 has none:
  in its design the inside switch only monitors, so no exit request ever reaches the controller.
- Counts alone are not evidence. A test keeps two wrong ports whose counts all match and which only the graph
  comparison rejects: FireOn and FireOff named the other way round, and an exit that drops a longer strike timer.
  The first is now also caught in one step by a test of each fire event's transition (the P9 review's F1).
- The explorer checks deadlock only when asked. The case tests ask, as TLC does by default, and no configuration of
  any opening has a state without a successor.

## Scope guard

The detailer's parts include electronic door control: the controller, its exit-request input and a forced-door
observer. Its fault stories describe ways a door fails to lock or fails open. On a synthetic opening they teach design
review. Bound to a real building's door schedule, they would become a list of that building's weak points. So every
fixture and example here uses made-up openings, and nothing in the package names a real door, building or product.
