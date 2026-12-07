# bim-pack-door-detailer

An unofficial, opt-in add-on for MutinyBIM. It wires an Openings hardware set into a modelled electrified opening,
then checks every reachable state of that opening: power loss, fire alarm, card, inside exit, timers. If a wiring
choice breaks a property, lint names the property and gives the shortest sequence of events that breaks it.

Every example and test uses made-up openings. The output is design intent only, never an approval.

- It needs the Openings add-on (`requires: openings ^0.2.0`). It reads the Openings door field
  `openings.hardware_set` and the hardware-set record, and never edits either.
- It is built only through the add-on contract: one catalog record type and five lint rules.

## Licence and provenance

Apache-2.0 (see LICENSE).

- The TLA+ modules in `formal/parts/`, the original configs of STR-1, MOR-1, STA-1, CLS-1, MAG-1, DLY-1, ELR-2, ELR-1 and
  LE-1 (every cfg except `unequal-timers.cfg` and LE-1's four wait-mode cfgs) and the expected verdicts in their
  `cases.json` files are ported from the author's private door
  detailer, an earlier project. Its owner owns that code and its TLA+ parts, and on 3 Dec 2026 stated that they license
  them under Apache-2.0. Every commit that adds them carries a Developer Certificate of Origin (DCO) `Signed-off-by`
  line.
- Porting replaced maker names, model numbers, document ids and bench references with generic role words. The behaviour,
  every non-comment TLA+ line and every config value are unchanged, except four identifiers renamed to role words in
  step 5 (an exit device's instance name and three sequencer contact names; `formal/README.md` lists them). Nothing else came from that project: no
  bibliography, receipt, bill of materials, generated sequence or graph. `formal/README.md` has the detail.
- Everything else was written or produced in this package: the `unequal-timers.cfg` files, LE-1's four wait-mode cfgs
  (`edge-wait`, `timer-or-confirm`, `native-gate`, `ack-wait`), the witness lengths, graph sizes, unequal-timer rows,
  categories and DLY-1's liveness records added to the `cases.json` files, the TypeScript explorer and ports, the rules, the check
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
  a pair, an operation STR-1 doesn't model, an unreadable stored operation, an unreadable detailing, or a detailing
  saved under another spelling of the set's id (`hw-1` for `HW-1`: reported with both ids, never attached). It also
  flags a detailing record whose id names no saved set: renaming a set moves its doors but not its detailing, so the
  finding sits on the orphaned record until it is saved under the set's new id.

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
| (the lock itself) | Openings set `electrifiedLock: fail_safe` and `egressSide: held_when_locked`, and no separate mechanical lock (anything else: model_not_checked) |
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
egress side, "until release paths are modelled". MAG-1 models them, and the warning stays. With the design constants,
MAG-1 verifies the stated electrical release paths under ideal contact, supply, sensor-event and leaf-motion
assumptions. Every modelled closed state admits the composite button-release and opening action; when the sensor is
powered, an accepted detection cuts coil power; and the modelled fire latch and the specified power-loss events produce
the stated electrical release. This is conditional design evidence beside the Openings warning. It does not establish
detection reliability, one-operation physical egress, release latency, or that the button's hold survives total power
loss (a legal trace with no Tick relocks the coil when power returns). With the exit button wired only to a controller
input, it confirms the warning as an error (`FreeEgress` fails in the starting state). With the sensor on an indication
input, a detection no longer frees the door, but the button still does. Openings' rule is unchanged: the warning still
shows on the door, and the detailer's silence or error beside it is the answer. Design intent only, not an approval.

MAG-1 is the largest opening so far: 35,184 states as designed (about 0.3 s to explore and check on a laptop), and at
most 79,104 at the largest timers the mapping passes. A verdict is computed once per set of constants and cached, but
the first one can take longer than one edit's lint budget; the kernel then skips that lint block, never the save.

## Step 4: DLY-1

DLY-1 is a delayed-egress opening, a category of its own. A fail-safe mag lock is fed through a delayed-egress
controller (`DelayedEgress`) and a latching fire relay. Pushing the bar starts a nuisance delay, and letting go within
it cancels. After the nuisance delay the countdown is committed: letting go no longer stops it. At the end of the total
delay (nuisance delay included) the controller releases the lock and stays released until a manual reset with the door
closed and the bar free. Loss of power or a fire alarm releases the lock; power coming back arms the controller again.

| DLY-1 constant | Comes from |
| --- | --- |
| (the lock itself) | Openings set `electrifiedLock: fail_safe` and `egressSide: held_when_locked`, and no separate mechanical lock (anything else: model_not_checked) |
| (the bar's initiating contact) | detailing `exitSwitchInput: other_input`, the delayed-egress controller's input (anything else: model_not_checked) |
| `CancelAfterCommit` | new detailing `initiatingContact` (`initiate_and_reset`, also on the reset or control input, is the fault; absent: `initiate_only`) |
| `FireBypassed` | detailing `fireRelayCuts` (`controller_input` leaves lock power on: the fault; absent: `lock_power`; `main_supply_only`: model_not_checked) |
| `NuisanceTicks` | new detailing `nuisanceDelayTicks` (0, 2, 4 or 6 ticks: 0 to 3 s; absent: 4; other values model_not_checked) |
| `ReleaseTicks` | new detailing `egressDelayTicks` (30 or 60 ticks: 15 or 30 s; absent: 30; other values model_not_checked) |
| `RequiredTicks`, `AllowedNuisanceTicks` | fixed at design.cfg's 30 (a 15 s required release) and 4 (a 2 s permitted nuisance delay): requirements, not settings |

The record takes a nuisance delay of 0 to 20 ticks and a total of 1 to 120; the rule checks only the values above and
refuses the rest as model_not_checked, with the reason (`DLY-1 checks a total delay of 30 or 60 ticks (15 or 30 s);
the detailing's egressDelayTicks is 20`). It also refuses an operator, a lock needing more than one operation, an
outside plate and the other openings' fields, and the other openings refuse DLY-1's three new fields.

Three kinds of finding, kept apart as the earlier project kept them:

- **Setting faults** (`door_detailer.egress_model`, an error): a 30 s total where 15 s is required (`ReleaseByDeadline`),
  a 3 s nuisance delay where 2 s is permitted (`NuisanceBound`), the initiating contact also on reset (`Irrevocable`:
  letting go after commitment cancels the exit), and the fire relay leaving lock power on (`FireRelease`). For example
  `D-1: DLY-1 model fails Irrevocable (committed exit cancelled) in 6 steps: bar pushed, 0.5 s, 0.5 s, 0.5 s, 0.5 s,
  bar let go; set HW-1 (+1 more).`
- **Qualification findings** (new rule `door_detailer.qualification`, a warning): checks no setting can fix. A
  delayed-egress door gives no immediate free exit from inside (`FreeEgress` fails in the starting state), and the
  controller's behaviour on power return isn't established, so a released door can relock over a power cycle without
  a manual reset (`ManualResetRequired`, in 34 states). Every checked DLY-1 door carries it: `D-1: DLY-1 qualification
  finding, not a setting fault: fails FreeEgress (the delay holds the door at rest) in its starting state; set HW-1
  (+1 more).` Whether delayed egress is acceptable on a door is for whoever approves it.
- **Liveness** (`EventuallyReleased`: every committed exit is eventually released, with time progressing) is TLC's
  alone. TLC checks it under weak fairness of `Tick` on `design.cfg` and `no-nuisance.cfg`. The explorer has no
  fairness and checks only safety, including the model's elapsed-time observer (`owed`, `age`, `releaseRecorded`,
  which give `ReleaseByDeadline`, `NoEarlyTimedRelease` and `AlarmUntilReset`). `cases.json` records TLC's liveness
  verdict beside the hash of the graph it is checked on; the test holds that hash to the explorer's graph and, once
  TLC's receipt lands, to TLC's graph and to the receipt's record that TLC ran its temporal check over every state.

On an exit door, Openings' `openings.egress_held_fail_safe` warning stays, and DLY-1 confirms its premise as a
qualification, not a wiring error. DLY-1 is small: 276 states as designed, 508 at its largest settings.

TLC's receipt for DLY-1 comes from the step 4 run (TLC 2.19, Colab CPU, 6 Dec 2026): all 8 cases matched, all 8
graphs (21 to 132 KB, committed as files) are byte-identical to the explorer's, and TLC checked `EventuallyReleased`
over all 276 (design) and 292 (no-nuisance) states.

## Step 5: ELR-2, ELR-1 and LE-1

Three openings from three new parts: an exit device with electric latch retraction (`ExitDeviceELR`), a door-operator
sequencer (`Sequencer`) and a low-energy swing operator (`LowEnergyOperator`).

- ELR-2: a manual opening. Panic or fire exit hardware with electric latch retraction (fail-secure: the latch relatches
  with power off), powered through a power transfer. A card retracts the latch for the grant time, an electrical
  dogging schedule holds it retracted, and the push bar always opens the door from inside. The device's own switch only
  signals (`exitSwitchInput: other_input`).
- ELR-1: a low-energy operator on the same exit device, with the lock and the operator on separate supplies. The inside
  plate reaches the controller's exit-request input and the sequencer; the outside plate reaches the sequencer through
  the controller's entry permit. The device's latch monitor feeds the sequencer's wait and, in series, the operator's
  ACTUATE line, so the motor starts only once the latch is retracted.
- LE-1: a low-energy operator and a fail-secure strike, each side on its own supply, with the plates wired as ELR-1's.
  The strike's release feeds the sequencer's wait and, in series, ACTUATE. Its competing wait designs (the release
  level, the sequencer's own gate, timer or release, an edge, an acknowledged release) are constants, and the detailing
  picks one.

| Constant | Comes from |
| --- | --- |
| (the lock, ELR-2 and ELR-1) | Openings set `electrifiedLock: fail_secure`, `latching` panic or fire exit hardware, a free egress side, no separate one-operation lock (anything else: model_not_checked) |
| (the lock, LE-1) | Openings set `electrifiedLock: fail_secure`, a latch, a free egress side, no other lock (anything else: model_not_checked) |
| (the operator) | Openings set `closingDevice: operator` for ELR-1 and LE-1; ELR-2 refuses one |
| `StrikeTime`, `EntryWindow`, `ExitUnlock` | the three timers (1 to 20 ticks, but LE-1's strike hold 1 to 40; absent: ELR-2 8, 4, 8; ELR-1 14, 6, 14; LE-1 30, 20, 8, design.cfg's) |
| `RetractionTicks` (ELR-2, ELR-1) | new detailing `retractionTicks` (1 to 4 ticks; absent: 2) |
| `FireBypass` (ELR-2, ELR-1) | detailing `fireRelayCuts` (`controller_input` is the fault; `main_supply_only`: model_not_checked) |
| `MechanicalDogAllowed` (ELR-2) | new detailing `mechanicalDogging` (`key_dogging` is the fault; absent: `none`) |
| `WrongRexInput` (ELR-2) | detailing `outsidePlate` (`exit_request_input`; `entry_permit`: model_not_checked) |
| `ExtraDeadbolt` (ELR-2, ELR-1) | Openings set `mechanicalLock` (`several_operations` or `key_tool_or_knowledge`) |
| `NativeGate`, `TimerOrConfirm` (ELR-1, LE-1), `EdgeWait`, `AckWait` (LE-1) | new detailing `sequencerWait` (`own_gate`, `timer_or_release`, `edge`, `acknowledged`; absent: `release_signal`; ELR-1 refuses `edge` and `acknowledged`) |
| `BypassGate` (ELR-1), `ActuateGated` (LE-1) | new detailing `actuateGate` (`bypassed` is the fault; absent: `release_in_series`) |
| `EarlyMonitor` (ELR-1) | new detailing `retractionMonitor` (`early_signal` is the fault; absent: `full_retraction`) |
| `FireOnCX` (LE-1) | new detailing `fireInputTo` (`sequencer`; absent: `operator`) |
| `MiswireOutsideToExit` (LE-1) | detailing `outsidePlate` (`exit_request_input`; `entry_permit` is the design; `none`: model_not_checked) |
| `OpDelay`, `WaitLimit`, `CXHold`, `FullOpen`, `HoldOpen`, `LatchClear`, `ServiceBound` | fixed at design.cfg's: the sequencer's and the operator's own settings, and the service requirement |
| `InitialEPTBroken`, `AllowEPTFault`, `AllowMidCyclePowerLoss`, `DropExitRequests` | always FALSE in the rules (see below) |

Each opening reads only its own fields, and the earlier openings refuse the new ones (STR-1, for example: `STR-1 has no
sequencer for an entry-permit plate`).

Rules for these openings:

- New `door_detailer.operator_against_latch` (error), ELR-1 and LE-1: the operator starts, or drives the leaf, while
  the latch is still held (`NoMotorStartWhileLocked`, `NoMotorAgainstHeldLatch`, `NoMotorAgainstLockedStrike`). It is
  its own claim because a motor against a held latch is a different hazard from a lost exit. For example `D-1: ELR-1
  model fails NoMotorAgainstHeldLatch (operator opens against a held latch) in 3 steps: card, outside plate, 0.5 s;
  set HW-1.`
- `door_detailer.egress_model` (error) reports the rest, for example `D-1: LE-1 model fails NoPoweredOpenDuringFire
  (operator opens during a fire alarm) in 2 steps: card, fire alarm; set HW-1.`
- `door_detailer.qualification` (warning), LE-1: a lock-supply loss in the middle of a door cycle relocks the strike
  under the moving operator (`NoMotorAgainstHeldLatchAcrossPowerStates`, the earlier project's mid-cycle-power-loss
  qualification). The design exempts that fault from `NoMotorAgainstLockedStrike`, so every checked LE-1 door carries
  the warning whatever its settings.

The rules explore with the power transfer intact, ELR-1's lock supply lost at rest only, and LE-1's controller keeping
every exit request. An open transfer conductor, a supply dropping mid-cycle and a controller that loses requests are
hardware failures, not settings; their cases are TLC-checked in `formal/openings/`.

Two things the mapping shows:

- LE-1's strike must outlast the operator's cycle. With the design's other settings, a card hold of 23 to 40 ticks
  passes and 22 or fewer fails `NoMotorAgainstLockedStrike`. So LE-1's strike hold alone takes 1 to 40 ticks (every
  other timer, and every other opening's strike time, 1 to 20); absent, it is design.cfg's 30.
- ELR-1's early latch monitor shows only when the stroke outlasts the sequencer's delay. At the default 2-tick stroke
  the latch is fully retracted by the time the motor starts, so it passes; at 3 or 4 ticks it fails, and TLC's
  `early-monitor` case uses 4.

ELR-2 is small (158 states as designed, at most 22,696 at its largest settings); LE-1 has 4,299 (at most 70,886, at a
card hold of 20 ticks or less) and ELR-1 4,652 (at most 49,655, about 1 s on a laptop).

**The TLC graph gate for ELR-2, ELR-1 and LE-1 is closed** by the step 5 run (TLC 2.19, the pinned v1.7.4 jar, Colab
CPU, 6 Dec 2026): 30 configurations, each graph byte-identical to the explorer's; 22 are committed as files and 8 over
512 KiB are pinned by hash. LE-1 has 13 cases: the earlier project's nine, plus one per competing wait mode, so every wait-mode branch of
the port is under the gate.

## Why the lint result can be trusted, and how far

1. The TLA+ model in `formal/` is the authority. TLC checks it (see `formal/README.md`).
2. TLC dumps the complete state graph for every configuration of an opening, and the graphs are committed in
   canonical form with TLC's receipt and logs. STR-1's six (the design, the four faults, and an unequal-timer case)
   come from the P8 round. MOR-1's, STA-1's and CLS-1's 17 come from the step 2 run: TLC 2.19 (the pinned v1.7.4 jar)
   on a Colab CPU runtime, 4 Dec 2026. A graph over 512 KiB is pinned in the receipt by the SHA-256 of TLC's canonical
   JSON and its repeated-edge list instead of being committed (MAG-1's are 1.3 to 6.4 MB). MAG-1's 6 come from the
   step 3 run: the same jar on a Colab CPU runtime, 6 Dec 2026, every graph pinned by hash. DLY-1's 8 wait on the
   step 4 run. ELR-2's 7, ELR-1's 10 and LE-1's 13 come from the step 5 run: the same jar on a Colab CPU runtime,
   6 Dec 2026, 8 of them pinned by hash.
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
