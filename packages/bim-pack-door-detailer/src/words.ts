/** Plain words for STR-1's properties and actions, as findings print them. Design intent only, not an approval. */
import type { Str1Property } from "./models/str1";

/** What breaking each property means at the door, in a few words. */
export const PROPERTY_MEANING: Readonly<Record<Str1Property, string>> = {
  TypeOK: "a value left its range",
  FreeEgress: "no free exit from inside",
  SecureAtRest: "strike released at rest",
  AuthorizedRelease: "strike released without a card or inside exit",
  NoFalseForcedDoorAlarm: "forced-door alarm on a normal exit",
  FailSecureOnPowerLoss: "strike released with power off",
  FireEgress: "no free exit during a fire alarm",
  FireDoesNotUnlock: "a fire alarm changes the strike",
};

/** Each STR-1 action as one step of a counterexample. */
export const STEP_WORDS: Readonly<Record<string, string>> = {
  Card: "card",
  InsideOpen: "inside exit",
  OutsideOpen: "opened from outside",
  OutsidePress: "outside plate",
  Close: "door closes",
  HonourExit: "controller releases strike",
  DropExit: "exit request lost",
  PowerLoss: "power off",
  PowerReturn: "power back",
  FireOn: "fire alarm",
  FireOff: "alarm reset",
  Tick: "0.5 s passes",
};

export function stepWords(action: string): string {
  return STEP_WORDS[action] ?? action;
}
