# formal/: the TLA+ models and how TLC checks them

Everything here is design intent for synthetic, generic openings. A model that passes is not an approval of any
installation, and no file describes a real door, building or product.

## Layout

- `parts/`: one TLA+ module per piece of hardware, plus one wiring module per opening.
  - `Supply.tla`: one DC feed that can be lost and restored.
  - `Strike.tla`: an electric strike in the frame, fail-secure or fail-safe. Stateless: the keeper is released exactly
    while its unlock condition holds.
  - `Panel.tla`: a single-door electronic controller. It has a strike relay, an entry-permit relay and an exit-request
    (REX) input, with timers in ticks of 0.5 s.
  - `PowerTransfer.tla`: a power transfer (EPT) carrying lock power from frame to leaf. Its conductor can open.
  - `ElectrifiedMortise.tla`: an electrified mortise lock, EU (fail-secure) or EL (fail-safe), whose function controls
    the outside lever only or both levers, with an inside exit switch (RX) on the inside lever.
  - `STR1Opening.tla`: STR-1, the wiring. It has a fail-secure strike, mechanical egress from inside, and the REX
    input on the controller. It also states seven invariants and one action property.
  - `MOR1Opening.tla`: MOR-1, an EU mortise powered through an EPT, with the inside lever free and its RX on the
    controller. Six invariants and one action property.
  - `STA1Opening.tla`: STA-1, a stair door. An EL mortise locks the stair side, and a fire alarm or loss of power
    unlocks it for re-entry; the inside lever stays free. Five invariants.
  - `CLS1Opening.tla`: CLS-1, a classroom lockdown door. An EU mortise, an inside lockdown button that holds the lock
    until an authorised reset, and an RX that only monitors. Six invariants and one action property.
  - `FireAlarmRelay.tla`: a latching fire alarm interface relay. A maintained alarm dominates reset; reset is its own
    event after the alarm clears. The opening decides what power its contact cuts.
  - `MagLock.tla`: an electromagnetic lock on the frame. Stateless: it holds exactly while its coil is powered and
    the leaf is closed.
  - `RexSensor.tla`: a PIR exit sensor's detection relay, with a hold timer, retrigger and a fail-safe or fail-secure
    mode on loss of the sensor's own power.
  - `TimedExitButton.tla`: a timed exit push button with a normally closed contact and a hold timer in the lock power
    path.
  - `MAG1Opening.tla`: MAG-1, a fail-safe mag lock with main and standby supplies. The exit sensor and the exit button
    break the lock's final DC directly, a latching fire relay cuts main and standby, and a card releases it through
    the controller. Eight invariants. Card's and Motion's guards are disjunctions (either supply powers the
    controller), so TLC produces their successor once per live supply; the port does the same (`src/models/mag1.ts`).
  - `DelayedEgress.tla`: a delayed-egress controller in the lock's power path: a nuisance delay that letting go
    cancels, then a committed countdown to release, held until a manual reset; local and remote alarms; loss of power
    releases and power return arms it again (an INFERRED gap, exposed on purpose by DLY-1's restart qualification).
  - `DLY1Opening.tla`: DLY-1, a fail-safe mag lock fed through the delayed-egress controller and a latching fire
    relay, with an elapsed-time observer (`owed`, `age`, `releaseRecorded`). Twelve invariants and one liveness
    property, `EventuallyReleased`, under `WF_vars(Tick)`. Its `Spec` is the only one here with fairness.
  - `ExitDeviceELR.tla`: an exit device (push bar) with electric latch retraction. The bar always retracts the latch
    mechanically; electrical retraction takes `RetractionTicks` ticks of a continuously energized coil, and a falling or
    rising delivered-power edge restarts the stroke from 0 (checked by the `NewStrokeStartsAtZero` action property).
    Optional key dogging; a latch monitor that can signal early (a fault).
  - `Sequencer.tla`: a door-operator sequencer between the controller and the operator. Three ways to wait for the lock
    before the operator command: an external release level (bounded by `WaitLimit`), its own gate, or a delay with
    early confirmation.
  - `LowEnergyOperator.tla`: a low-energy swing operator on a closer: it starts only from rest, holds at full open,
    then closes. Travel targets come from the caller.
  - `ELR2Opening.tla`: ELR-2, a manual opening with the ELR exit device through a power transfer, a card's momentary
    retraction and an electrical dogging schedule. Seven invariants and `NewStrokeStartsAtZero`.
  - `ELR1Opening.tla`: ELR-1, a low-energy operator on the ELR exit device, on separate lock and operator supplies; the
    latch monitor feeds the sequencer's wait and, in series, ACTUATE. Seven invariants and `NewStrokeStartsAtZero`.
  - `LE1Opening.tla`: LE-1, a low-energy operator and a fail-secure strike, each side on its own supply; the plates,
    the release and the entry permit meet at dry contacts. The competing wait modes are constants. Its plates' guards
    are disjunctions where a plate reaches two inputs, so TLC produces those successors once per true disjunct (the
    inside plate under `FireOnCX`, the outside plate under `NativeGate` or `MiswireOutsideToExit`, the dropped request
    under `DropExitRequests`); the port does the same (`src/models/le1.ts`).
  - `LE1LibraryOpening.tla`: LE-1's checked module. It extends `LE1Opening` and adds two qualification properties
    without replacing anything: `NoMotorAgainstHeldLatchAcrossPowerStates` and `AllPowerExit`.
- `openings/<ID>/`: `design.cfg` (the nominal settings and every check), one `.cfg` per injected fault or supporting
  check, and `cases.json`, the expected verdict for each config: the property TLC must name, the counterexample length,
  and the size of the complete graph. STR-1, MOR-1 and STA-1 also have `unequal-timers.cfg` (the design wiring with
  strike 8, entry window 3 and exit unlock 6 ticks), and MAG-1 has one with card grant 4, sensor hold 3 and button
  hold 6 ticks (its design.cfg gives the grant and the sensor the same 2, so a port that swapped them would pass every
  other MAG-1 graph). MAG-1's and DLY-1's fault cfgs are named as in the earlier project with hyphens for underscores;
  ELR-2's and ELR-1's `normal.cfg` is `design.cfg` here. LE-1 adds four cfgs written here, one per competing wait mode
  (`edge-wait`, `timer-or-confirm`, `native-gate`, `ack-wait`: design.cfg with one switch on and design's checks). MOR-1's `egress-with-ept-fault.cfg` lets the EPT conductor open and
  checks that free egress, fire egress and fail-secure on power loss still hold.
  - DLY-1's and LE-1's `cases.json` rows (and step 5's others) also carry a `category` (design, fault or qualification,
    as in the earlier project: DLY-1's `immediate-egress` and `restart-retention` and LE-1's `mid-cycle-power-loss` and
    `all-power-exit` are qualifications, not setting faults; a qualification may pass) and, on `design` and
    `no-nuisance`, a `liveness` record: TLC's verdict on `EventuallyReleased` and the SHA-256 of the canonical graph it
    is checked on. The explorer checks no liveness; `scripts/check.mjs` counts such a pass only if TLC logged its
    temporal check over the whole state space, and writes that into the receipt.
  - TLC's output is committed beside them: `results.json` (the receipt), `proof/` (TLC's logs) and `graph/` (one
    canonical complete graph per config, for each graph under the file limit). The tests require the receipt and the
    logs for every opening, and a graph file exactly where the receipt names one. STR-1's come from the P8
    round; MOR-1's, STA-1's and CLS-1's from the step 2 run (TLC 2.19, Colab CPU, 4 Dec 2026, 17 configs); MAG-1's
    from the step 3 run (TLC 2.19, Colab CPU, 6 Dec 2026, 6 configs, every graph pinned by hash, so it has no
    `graph/` folder); DLY-1's from the step 4 run (TLC 2.19, Colab CPU, 6 Dec 2026, 8 configs, every graph a file);
    ELR-2's, ELR-1's and LE-1's from the step 5 run (TLC 2.19, Colab CPU, 6 Dec 2026, 30 configs; 22 graphs as files,
    8 over the limit pinned by hash). An opening added later may carry `graph/PENDING-TLC.md` until its TLC run lands,
    only while the graph test lists it as allowed to wait. None does now.
  - A canonical graph over 512 KiB (`GRAPH_FILE_LIMIT_BYTES`) is not written as a file. The receipt pins it by the
    SHA-256 of TLC's canonical JSON (with `file: null` and its size), and the explorer's canonical JSON must hash the
    same. Every receipt written since step 3 also pins each graph's repeated-edge list: the edges TLC produced more
    than once, with their counts, which the canonical graph itself keeps only as a total.

## Labels

Comments use four labels. CITED means a public source states it (none in this step). STATED means a design decision
written into the model. INFERRED means an abstraction derived from other facts, such as the strike responding
instantly. TO MEASURE means an unknown that needs a bench, such as keeper release and relatch time.

## Where these files came from

The parts, the nine opening wirings (and LE-1's checked extension), the original configs of STR-1, MOR-1, STA-1, CLS-1,
MAG-1, DLY-1, ELR-2, ELR-1 and LE-1 and the expected
verdicts in their `cases.json` files are ported from the author's private door detailer. Its owner owns that code and its TLA+
parts, and on 3 Dec 2026 stated that they license them under Apache-2.0 (the package LICENSE). Every commit that adds
them carries a Developer Certificate of Origin (DCO) `Signed-off-by` line. The `unequal-timers.cfg` files were written
here, and so were LE-1's four wait-mode cfgs and the witness lengths, graph sizes and unequal-timer rows in the
`cases.json` files. In porting, every maker name, model number, data-sheet or document id and bench-test reference was
replaced by generic role words. The behaviour, every non-comment line of TLA+ and every config value are unchanged,
except four identifiers that carried a product's wording, renamed in step 5 wherever they occur: the exit device's
instance (`Elr`), and the sequencer's contacts `enableIn` (maintained access enable), `fireIn` (maintained fire) and
`OutsideEnabled` (its outside input enabled). Bibliographies, receipts from the
earlier project, bills of materials, generated sequences and graphs were not ported; receipts here are produced by this
package's own runs.

## Running TLC

TLC is not a dependency. `scripts/check.mjs` needs Node 18 or later, Java 11 or later, and the TLA+ tools jar from
the tlaplus v1.7.4 release (TLC 2.19 of 08 August 2024, rev 5a47802, MIT licence):

    https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar
    sha256 936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88

The jar is never committed. The script refuses any other build.

    TLA2TOOLS=/absolute/path/tla2tools.jar node scripts/check.mjs [--only MOR-1,STA-1,CLS-1]

For every case, the script runs TLC with one worker and seed 1, on the case's own cfg, so TLC's default deadlock
check stays on. A pass case must finish with no error. A fault case must name its exact property, exit with code 12
(invariant) or 13 (action property), and give a counterexample of the expected length. Then it dumps each config's complete state graph (`-dump dot,actionlabels`, with no checks and
deadlock allowed) and puts it in canonical form (`scripts/tlc-graph.mjs`). It writes the graph, the logs and
`results.json`. The receipt pins the jar, the TLA+ module bytes, `cases.json` and every config. The tests hold each
opening's receipt to the modules that opening reads (its own module and every module it EXTENDS or INSTANCEs), so a
module added for another opening doesn't void it. If a source changes
during the run, the run fails. `allGraphsAgree` is true only with one agreeing graph per case, so a run with
`--no-graphs` can't pass the tests.

## How the add-on uses this

The lint rule runs a TypeScript port of each opening (`src/models/`) through a breadth-first explorer
(`src/explore.ts`). The port is trusted only because `__tests__/graph.test.ts` proves that its complete graph is
byte-identical to TLC's for every config here. That test is mandatory for every opening: without TLC's graphs and
receipt it fails. If the TLA+ or the port changes, the graphs no longer match and the test fails until TLC is rerun.

The proof covers the constants in these configs only. For other timer settings the port is a literal transcription
that TLC hasn't checked. To widen coverage, add a cfg and its `cases.json` row and rerun TLC.
