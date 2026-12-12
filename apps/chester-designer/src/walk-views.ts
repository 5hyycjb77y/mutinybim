import type { XY } from "./walk-map";

/** Local plan metres and radians. Zero yaw faces +Y. Only the name is ever drawn. */
export type WalkPose = XY & { yaw: number; pitch: number };
type Standpoint = { name: string; pose: WalkPose };
export type WalkViews = {
  capture(): WalkPose | null;
  restore(pose: WalkPose): boolean;
  saved(): Standpoint[];
};
const key = "519-chester.stand-here.v1";

export function validPose(pose: WalkPose | null | undefined): pose is WalkPose {
  return !!pose && [pose.x, pose.y, pose.yaw, pose.pitch].every(Number.isFinite)
    && Math.abs(pose.pitch) <= 1.4;
}

/** A copy with no extra fields. Never serialize the camera object or merge viewpoints into Share. */
export function copyPose({ x, y, yaw, pitch }: WalkPose): WalkPose {
  return { x, y, yaw, pitch };
}

const clean = (name: unknown) => typeof name === "string" ? name.trim().replace(/\s+/g, " ").slice(0, 72) : "";
export function viewpoints(storage: () => Pick<Storage, "getItem" | "setItem"> = () => window.localStorage) {
  function read(): Standpoint[] | null {
    try {
      const data = JSON.parse(storage().getItem(key) ?? "[]");
      if (!Array.isArray(data)) return null;
      return data.filter(item => clean(item?.name) && validPose(item.pose))
        .map(item => ({ name: clean(item.name), pose: copyPose(item.pose) }));
    } catch {
      return null;
    }
  }
  function saved() { return read() ?? []; }
  function save(name: string, pose: WalkPose) {
    const title = clean(name);
    if (!title || !validPose(pose)) return false;
    const prior = read();
    if (!prior) return false;
    const views = prior.filter(item => item.name.toLowerCase() !== title.toLowerCase());
    try {
      storage().setItem(key, JSON.stringify([{ name: title, pose: copyPose(pose) }, ...views]));
      return true;
    } catch {
      return false;
    }
  }
  return { saved, save };
}
