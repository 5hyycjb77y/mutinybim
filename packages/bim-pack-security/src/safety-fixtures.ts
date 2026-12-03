import type { AbstractMachine } from "./explorer";

export const abstractCounter: AbstractMachine<number> = {
  initial: 0,
  events: ["hold", "increment", "reset"],
  step(n, event) {
    switch (event) {
      case "hold": return n;
      case "increment": return n < 2 ? n + 1 : undefined;
      case "reset": return 0;
      default: return undefined;
    }
  },
  invariants: [{ id: "within_bounds", holds: n => Number.isInteger(n) && n >= 0 && n <= 2 }],
};

const readings = {
  ready:     { freeEgress: true, releaseConfirmed: false, running: false, faulted: false },
  confirmed: { freeEgress: true, releaseConfirmed: true,  running: false, faulted: false },
  moving:    { freeEgress: true, releaseConfirmed: true,  running: true,  faulted: false },
  fault:     { freeEgress: true, releaseConfirmed: false, running: false, faulted: true  },
} as const;
type Mode = keyof typeof readings;

function nextMode(mode: Mode, event: string): Mode | undefined {
  switch (event) {
    case "hold": return mode;
    case "confirm": return mode === "ready" ? "confirmed" : undefined;
    case "cycle": return mode === "confirmed" ? "moving" : undefined;
    case "settle": return mode === "confirmed" || mode === "moving" ? "ready" : undefined;
    case "fault": return "fault";
    case "recover": return mode === "fault" ? "ready" : undefined;
    default: return undefined;
  }
}

/** A synthetic supervisor with independent observations at each abstract mode. */
export const abstractEgress: AbstractMachine<Mode> = {
  initial: "ready",
  events: ["hold", "confirm", "cycle", "settle", "fault", "recover"],
  step: nextMode,
  invariants: [
    { id: "free_egress", holds: mode => readings[mode].freeEgress },
    { id: "release_before_motion", holds: mode => !readings[mode].running || readings[mode].releaseConfirmed },
    { id: "fault_rest", holds: mode => !readings[mode].faulted || (readings[mode].freeEgress && !readings[mode].running) },
    { id: "fault_response", holds: (mode, step) => step(mode, "fault") === "fault" },
  ],
};

/** Recovery models restoration to the abstract supervisor's idle state. */
export const abstractRestoration: AbstractMachine<Mode> = {
  ...abstractEgress,
  invariants: [...abstractEgress.invariants, {
    id: "restored_egress", holds: (mode, step) => {
      if (!readings[mode].faulted) return true;
      const restored = step(mode, "recover");
      return restored !== undefined && readings[restored].freeEgress && !readings[restored].faulted && !readings[restored].running;
    },
  }],
};
