/**
 * The add-on's Showcase doors, for a host that loads the add-on by choice. A list of raw commands, run by the host
 * with its own command schema in a pack set holding Openings, this add-on and Architecture. Nothing here runs unless a
 * host asks for it.
 *
 * Three made-up STR-1 doors in one wall, each with its own Openings hardware set and detailing record:
 * - DD-1: the outside plate wired to the controller's exit-request input, so the strike releases without a card or an
 *   inside exit (egress_model: AuthorizedRelease).
 * - DD-2: the same hardware wired as designed: no finding (the near miss).
 * - DD-3: the inside exit switch on the wrong input, so a normal exit raises a forced-door alarm
 *   (egress_model: NoFalseForcedDoorAlarm).
 * Every value is made up. Design intent only, never an approval.
 */
import { DETAILING_TYPE } from "./ids";

export interface DetailerShowcaseOptions {
  /** The level the wall and doors go on. The host's own level; the commands don't create one. */
  readonly levelId: string;
  /** The wall's start point, in millimetres. Default 0, -4000 (clear of the Openings sheet's wall at 0, 0). */
  readonly origin?: { readonly x: number; readonly y: number };
  /** Prefix for every id the commands create. Default "dd". */
  readonly idPrefix?: string;
}

/** The doors, by mark: what each shows. */
export const DETAILER_SHOWCASE_DOORS = {
  "DD-1": "an outside plate on the exit-request input: the strike releases without a card (egress_model)",
  "DD-2": "the same opening wired as designed: no finding",
  "DD-3": "the inside exit switch on the wrong input: a forced-door alarm on a normal exit (egress_model)",
} as const;

/** The commands that add the doors. Every call returns new objects. */
export function doorDetailerShowcaseCommands(options: DetailerShowcaseOptions): readonly Record<string, unknown>[] {
  const { levelId } = options;
  const { x, y } = options.origin ?? { x: 0, y: -4000 };
  const p = options.idPrefix ?? "dd";
  const mark = (n: number) => (p === "dd" ? `DD-${n}` : `DD-${n} [${p}]`);
  const wall = `${p}-wall`;
  const setId = (n: number) => `${p}-hw-${n}`;
  const wiring: Record<number, Record<string, string>> = {
    1: { exitSwitchInput: "exit_request_input", outsidePlate: "exit_request_input" },
    2: { exitSwitchInput: "exit_request_input", outsidePlate: "none" },
    3: { exitSwitchInput: "other_input", outsidePlate: "none" },
  };
  const commands: Record<string, unknown>[] = [
    { type: "create_element", elementId: wall, kind: "wall", levelId, size: { thicknessMm: 200, heightMm: 3000 }, placement: { kind: "line", start: { x, y }, end: { x: x + 7500, y } } },
  ];
  for (const n of [1, 2, 3]) {
    commands.push({
      type: "save_catalog_entry",
      entry: {
        type: "openings.hardware_set", id: setId(n), name: `Door detailer example ${n}`, closingDevice: "closer", latching: "positive_latch",
        holdOpen: "none", pairHardware: "none", handed: "RH", electrifiedLock: "fail_secure", egressSide: "free",
      },
    });
    commands.push({ type: "save_catalog_entry", entry: { type: DETAILING_TYPE, id: setId(n), opening: "STR-1", ...wiring[n] } });
    commands.push({
      type: "create_hosted", elementId: `${p}-door-${n}`, kind: "opening", openingType: "door", mark: mark(n), hostId: wall,
      s: 1500 + (n - 1) * 2500, side: 1, size: { widthMm: 900, heightMm: 2100 },
      values: { "architecture.door_operation": "SINGLE_SWING_RIGHT", "architecture.door_handing": "RH", "openings.hardware_set": setId(n) },
    });
  }
  return commands;
}
