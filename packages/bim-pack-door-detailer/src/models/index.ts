/**
 * The modelled openings this package ports, by id: each one's TLA+ module, design.cfg's constants and checks, and the
 * port, its timer limits and its state budget. The tests walk this table and formal/openings/ together, so an opening
 * listed here is held to its cases.json and, once TLC's graphs are committed, to TLC's graphs byte for byte.
 */
import type { Spec, State } from "../explore";
import { OPENING_IDS, type OpeningId } from "../ids";
import { CLS1_DESIGN, CLS1_DESIGN_INVARIANTS, CLS1_DESIGN_PROPERTIES, CLS1_SWITCHES, CLS1_VARIABLES, cls1Spec } from "./cls1";
import type { ModelOptions } from "./common";
import { DLY1_DESIGN, DLY1_DESIGN_INVARIANTS, DLY1_DESIGN_PROPERTIES, DLY1_LIVENESS_PROPERTIES, DLY1_QUALIFICATION_INVARIANTS, DLY1_SWITCHES, DLY1_VARIABLES, dly1Spec } from "./dly1";
import { ELR1_DESIGN, ELR1_DESIGN_INVARIANTS, ELR1_DESIGN_PROPERTIES, ELR1_SWITCHES, ELR1_VARIABLES, elr1Spec } from "./elr1";
import { ELR2_DESIGN, ELR2_DESIGN_INVARIANTS, ELR2_DESIGN_PROPERTIES, ELR2_SWITCHES, ELR2_VARIABLES, elr2Spec } from "./elr2";
import { LE1_DESIGN, LE1_DESIGN_INVARIANTS, LE1_DESIGN_PROPERTIES, LE1_QUALIFICATION_INVARIANTS, LE1_SWITCHES, LE1_VARIABLES, le1Spec } from "./le1";
import { MAG1_DESIGN, MAG1_DESIGN_INVARIANTS, MAG1_DESIGN_PROPERTIES, MAG1_SWITCHES, MAG1_VARIABLES, mag1Spec } from "./mag1";
import { MOR1_DESIGN, MOR1_DESIGN_INVARIANTS, MOR1_DESIGN_PROPERTIES, MOR1_SWITCHES, MOR1_VARIABLES, mor1Spec } from "./mor1";
import { STA1_DESIGN, STA1_DESIGN_INVARIANTS, STA1_DESIGN_PROPERTIES, STA1_SWITCHES, STA1_VARIABLES, sta1Spec } from "./sta1";
import { STR1_DESIGN, STR1_DESIGN_INVARIANTS, STR1_DESIGN_PROPERTIES, STR1_VARIABLES, str1Spec } from "./str1";

/** Every modelled opening the rules can check: ids.ts' list, so the two can't drift. */
export const MODEL_IDS = OPENING_IDS;
export type ModelId = OpeningId;

export type ModelConstants = Readonly<Record<string, boolean | number>>;

export interface OpeningModel {
  readonly id: ModelId;
  /** The TLA+ module in formal/parts/ that the port transcribes. */
  readonly module: string;
  readonly variables: readonly string[];
  /** design.cfg's constants, and the switches among them (each Boolean). */
  readonly design: ModelConstants;
  readonly switches: readonly string[];
  /** design.cfg's checks, in its order. */
  readonly designInvariants: readonly string[];
  readonly designProperties: readonly string[];
  /**
   * design.cfg's temporal (liveness) properties, which only TLC checks: the explorer has no fairness. The tests leave
   * them out of what the explorer checks and hold cases.json's record of TLC's verdict to the graph instead. DLY-1 only.
   */
  readonly livenessProperties?: readonly string[];
  /** Invariants the category or an unestablished product behaviour fails whatever the settings (qualification findings). DLY-1 and LE-1. */
  readonly qualificationInvariants?: readonly string[];
  readonly spec: (c: ModelConstants, options?: ModelOptions) => Spec<State>;
  /** Each timer constant and the largest value the rules pass for it (the budget tests explore at these). */
  readonly timerLimits: Readonly<Record<string, number>>;
  /** The most distinct states the rules let the explorer reach for this opening before it gives up (model_not_checked). */
  readonly maxStates: number;
}

/** The controller timers STR-1, MOR-1, STA-1 and CLS-1 share, each 1 to 20 ticks in the detailing. */
const PANEL_TIMERS = { StrikeTime: 20, EntryWindow: 20, ExitUnlock: 20 } as const;

const erase = <C, S extends State>(spec: (c: C, options?: ModelOptions) => Spec<S>) => spec as unknown as OpeningModel["spec"];
const constants = (c: object) => c as ModelConstants;

export const OPENING_MODELS: Readonly<Record<ModelId, OpeningModel>> = {
  "STR-1": {
    id: "STR-1", module: "STR1Opening", variables: STR1_VARIABLES, design: constants(STR1_DESIGN),
    switches: ["StrikeFailSecure", "WrongRexInput", "OutsideToRex", "ElectrifiedInside"],
    designInvariants: STR1_DESIGN_INVARIANTS, designProperties: STR1_DESIGN_PROPERTIES, spec: erase(str1Spec), timerLimits: PANEL_TIMERS, maxStates: 50_000,
  },
  "MOR-1": {
    id: "MOR-1", module: "MOR1Opening", variables: MOR1_VARIABLES, design: constants(MOR1_DESIGN), switches: MOR1_SWITCHES,
    designInvariants: MOR1_DESIGN_INVARIANTS, designProperties: MOR1_DESIGN_PROPERTIES, spec: erase(mor1Spec), timerLimits: PANEL_TIMERS, maxStates: 50_000,
  },
  "STA-1": {
    id: "STA-1", module: "STA1Opening", variables: STA1_VARIABLES, design: constants(STA1_DESIGN), switches: STA1_SWITCHES,
    designInvariants: STA1_DESIGN_INVARIANTS, designProperties: STA1_DESIGN_PROPERTIES, spec: erase(sta1Spec), timerLimits: PANEL_TIMERS, maxStates: 50_000,
  },
  "CLS-1": {
    id: "CLS-1", module: "CLS1Opening", variables: CLS1_VARIABLES, design: constants(CLS1_DESIGN), switches: CLS1_SWITCHES,
    designInvariants: CLS1_DESIGN_INVARIANTS, designProperties: CLS1_DESIGN_PROPERTIES, spec: erase(cls1Spec), timerLimits: PANEL_TIMERS, maxStates: 50_000,
  },
  // design.cfg alone has 35,184 states (PushTicks 60 is a 30 s button hold). The rules pass at most 4 ticks for the
  // card grant and the sensor hold, and 60 for the button: at most 79,104 states.
  "MAG-1": {
    id: "MAG-1", module: "MAG1Opening", variables: MAG1_VARIABLES, design: constants(MAG1_DESIGN), switches: MAG1_SWITCHES,
    designInvariants: MAG1_DESIGN_INVARIANTS, designProperties: MAG1_DESIGN_PROPERTIES, spec: erase(mag1Spec),
    timerLimits: { GrantTicks: 4, RexTicks: 4, PushTicks: 60 }, maxStates: 100_000,
  },
  // design.cfg has 276 states. The rules pass the controller's nuisance delay (0, 2, 4 or 6 ticks) and total delay
  // (30 or 60 ticks); the design's required release (30) and permitted nuisance (4) are fixed. At the largest (6 and 60): 508 states.
  "DLY-1": {
    id: "DLY-1", module: "DLY1Opening", variables: DLY1_VARIABLES, design: constants(DLY1_DESIGN), switches: DLY1_SWITCHES,
    designInvariants: DLY1_DESIGN_INVARIANTS, designProperties: DLY1_DESIGN_PROPERTIES, livenessProperties: DLY1_LIVENESS_PROPERTIES,
    qualificationInvariants: DLY1_QUALIFICATION_INVARIANTS, spec: erase(dly1Spec),
    timerLimits: { NuisanceTicks: 6, ReleaseTicks: 60, RequiredTicks: 30, AllowedNuisanceTicks: 4 }, maxStates: 10_000,
  },
  // design.cfg has 158 states. The rules pass the controller's three timers (1 to 20 ticks) and the exit device's
  // retraction stroke (1 to 4 ticks); the service bound is the design's. At the largest, with every switch the mapping
  // can set: at most 22,696 states.
  "ELR-2": {
    id: "ELR-2", module: "ELR2Opening", variables: ELR2_VARIABLES, design: constants(ELR2_DESIGN), switches: ELR2_SWITCHES,
    designInvariants: ELR2_DESIGN_INVARIANTS, designProperties: ELR2_DESIGN_PROPERTIES, spec: erase(elr2Spec),
    timerLimits: { ...PANEL_TIMERS, RetractionTicks: 4, ServiceBound: 4 }, maxStates: 50_000,
  },
  // design.cfg has 4,299 states. The rules pass the entry window and the exit hold (1 to 20 ticks), and the card hold
  // (1 to 40 ticks; absent: the design's 30); the sequencer and operator settings are the design's. With entry window and
  // exit hold at 20, in every wait mode and with every switch the mapping can set, the count is largest at a card hold of
  // 20 or less (70,886 states) and falls as the hold grows past the exit hold: 66,952 at 21, 41,306 at 30, 32,616 at 40.
  "LE-1": {
    id: "LE-1", module: "LE1LibraryOpening", variables: LE1_VARIABLES, design: constants(LE1_DESIGN), switches: LE1_SWITCHES,
    designInvariants: LE1_DESIGN_INVARIANTS, designProperties: LE1_DESIGN_PROPERTIES, qualificationInvariants: LE1_QUALIFICATION_INVARIANTS, spec: erase(le1Spec),
    timerLimits: { StrikeTime: 40, EntryWindow: 20, ExitUnlock: 20, OpDelay: 1, WaitLimit: 4, CXHold: 8, LatchClear: 2, FullOpen: 6, HoldOpen: 10 }, maxStates: 100_000,
  },
  // design.cfg has 4,652 states. The rules pass the controller's three timers (1 to 20 ticks) and the retraction stroke
  // (1 to 4 ticks); the sequencer, operator and service-bound settings are the design's. At the largest, with every
  // switch and wait mode the mapping can set: at most 49,655 states (about 1 s on a laptop, then cached).
  "ELR-1": {
    id: "ELR-1", module: "ELR1Opening", variables: ELR1_VARIABLES, design: constants(ELR1_DESIGN), switches: ELR1_SWITCHES,
    designInvariants: ELR1_DESIGN_INVARIANTS, designProperties: ELR1_DESIGN_PROPERTIES, spec: erase(elr1Spec),
    timerLimits: { ...PANEL_TIMERS, OpDelay: 1, WaitLimit: 6, CXHold: 8, FullOpen: 3, HoldOpen: 1, LatchClear: 1, RetractionTicks: 4, ServiceBound: 8 }, maxStates: 100_000,
  },
};
