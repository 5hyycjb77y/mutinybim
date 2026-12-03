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
  - `STR1Opening.tla`: STR-1, the wiring. It has a fail-secure strike, mechanical egress from inside, and the REX
    input on the controller. It also states seven invariants and one action property.
- `openings/STR-1/`: `design.cfg` (the nominal settings and every check), one `.cfg` per injected fault, and
  `cases.json`, the expected verdict for each config: the property TLC must name, the counterexample length, and the
  size of the complete graph.
  - After TLC has run, the folder also holds `results.json` (the receipt), `proof/` (TLC's logs) and `graph/` (one
    canonical complete graph per config).

## Labels

Comments use four labels. CITED means a public source states it (none in this step). STATED means a design decision
written into the model. INFERRED means an abstraction derived from other facts, such as the strike responding
instantly. TO MEASURE means an unknown that needs a bench, such as keeper release and relatch time.

## Where these files came from

The parts and STR-1 wiring are ported from the author's private door detailer. Its rights holder contributes them under
Apache-2.0. In porting, every maker name, model number, data-sheet or document id and bench-test reference was replaced
by generic role words. The behaviour, every non-comment line of TLA+ and every config value are unchanged.
Bibliographies, receipts from the earlier project, bills of materials, generated sequences and graphs were not ported;
receipts here are produced by this package's own runs.

## Running TLC

TLC is not a dependency. `scripts/check.mjs` needs Node 18 or later, Java 11 or later, and the TLA+ tools jar from
the tlaplus v1.7.4 release (TLC 2.19 of 08 August 2024, rev 5a47802, MIT licence):

    https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar
    sha256 936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88

The jar is never committed. The script refuses any other build.

    TLA2TOOLS=/absolute/path/tla2tools.jar node scripts/check.mjs

For every case, the script runs TLC with one worker and seed 1. A pass case must finish with no error. A fault case
must name its exact property, exit with code 12 (invariant) or 13 (action property), and give a counterexample of the
expected length. Then it dumps each config's complete state graph (`-dump dot,actionlabels`, with no checks and
deadlock allowed) and puts it in canonical form (`scripts/tlc-graph.mjs`). It writes the graph, the logs and
`results.json`. The receipt pins the jar, the TLA+ module bytes, `cases.json` and every config. If a source changes
during the run, the run fails.

## How the add-on uses this

The lint rule runs a TypeScript port of each opening (`src/models/`) through a breadth-first explorer
(`src/explore.ts`). The port is trusted only because `__tests__/graph.test.ts` proves that its complete graph is
byte-identical to TLC's, for the design config and every fault config. If the TLA+ or the port changes, the graphs
no longer match and the test fails until TLC is rerun.
