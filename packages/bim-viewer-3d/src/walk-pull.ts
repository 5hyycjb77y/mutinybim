import * as THREE from "three";
import { isTyping } from "./walk-keys";
import type { WallProposal, WallTouch } from "./walk-wrist";

/** What + and − add to a wall or take off it (mm). */
export const WALL_STEP_MM = 10;
/** A wall grows both ways from its line. Pulled, each face goes in whole millimeters, so the wall goes in twos. */
const PULL_STEP_MM = 2;
/** What a pixel of the pointer's travel adds to the wall (mm): little enough to stop on any size by hand. */
const MM_PER_PIXEL = 0.5;
/** A ghost is drawn no thinner or thicker than this (mm). What the wall may be is the page's to say. */
const THINNEST_MM = 2;
const THICKEST_MM = 1000;
/** Someone who walks this far off lets go (m). */
const LET_GO_M = 1;

/** What a change to a wall asks of the page. The walk works out a size and edits nothing: whoever may edit the model lends it this. */
export interface WallEditor {
  /** Why this wall can't be this thick, in words, asked at each new size of a pull. Null when it can. */
  refuses(wallId: string, thicknessMm: number): string | null;
  /** They have hold of a wall. `problem`: why the size it is at won't do. */
  pulling(problem: string | null): void;
  /** They let go and want nothing changed. `why`: when that needs saying. */
  dropped(why: string | null): void;
  /** They settled on this size: make it one edit, or tell them why not. */
  edit(wallId: string, thicknessMm: number): void;
}

export interface WallPullHost {
  readonly canvas: HTMLElement;
  readonly camera: THREE.PerspectiveCamera;
  /** The wall under their finger. Null in a game, on a ride and wherever something else wants the hands. */
  touched(): WallTouch | null;
  /** Show a size being tried, or stop. */
  propose(proposal: WallProposal | null): void;
  /** Give the pointer's travel to the hand in place of the head, or back. */
  grab(hand: ((right: number, down: number) => void) | null): void;
}

interface Pull {
  readonly wallId: string;
  readonly fromMm: number;
  readonly eye: THREE.Vector3;
  /** The pointer was locked when it began. */
  readonly locked: boolean;
  /** How far the pointer has gone the way the wall's face looks, in pixels. */
  gone: number;
  sizeMm: number;
}

const right = new THREE.Vector3();

/** How far this travel of the pointer goes the way the face looks. Down the screen is toward them, right is to their right. */
function outward(camera: THREE.Camera, { x, y }: WallTouch["out"], across: number, down: number): number {
  right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  // The plan's y is the scene's -z.
  return across * (right.x * x - right.z * y) + down * (-right.z * x - right.x * y);
}

/**
 * Changes the wall under a walker's finger: + and − by one step, or hold the
 * button and pull. Only a ghost moves until they let go, and that asks for one
 * edit. The model is never touched from here.
 */
export class WallPull {
  private pull: Pull | null = null;

  constructor(private readonly host: WallPullHost, private readonly editor: WallEditor) {
    window.addEventListener("keydown", this.key, true);
    window.addEventListener("mouseup", this.up, true);
    window.addEventListener("blur", this.lost);
    document.addEventListener("pointerlockchange", this.lock);
    host.canvas.addEventListener("mousedown", this.down);
  }

  /** Once a frame, before the wrist: show the size the hand has got to. */
  step(): void {
    const { pull, host } = this;
    if (!pull) return;
    if (host.touched()?.wallId !== pull.wallId || host.camera.position.distanceTo(pull.eye) > LET_GO_M) return this.drop("You let go of the wall. Nothing was changed.");
    const pulled = pull.fromMm + Math.round((pull.gone * MM_PER_PIXEL) / PULL_STEP_MM) * PULL_STEP_MM;
    const sizeMm = THREE.MathUtils.clamp(pulled, THINNEST_MM, THICKEST_MM);
    if (sizeMm === pull.sizeMm) return;
    pull.sizeMm = sizeMm;
    const problem = sizeMm === pull.fromMm ? null : this.editor.refuses(pull.wallId, sizeMm);
    host.propose(sizeMm === pull.fromMm ? null : { wallId: pull.wallId, thicknessMm: sizeMm, ...(problem ? { says: "Not possible" } : {}) });
    this.editor.pulling(problem);
  }

  private readonly down = (event: MouseEvent) => {
    if (event.button !== 0 || event.ctrlKey || event.defaultPrevented || this.pull) return;
    const touch = this.host.touched();
    if (!touch) return;
    if (touch.side === "edge") return this.editor.dropped("Take hold of a side of the wall to pull it.");
    const { out } = touch, { camera, canvas } = this.host;
    const pull: Pull = { wallId: touch.wallId, fromMm: touch.thicknessMm, eye: camera.position.clone(), locked: document.pointerLockElement === canvas, gone: 0, sizeMm: touch.thicknessMm };
    this.pull = pull;
    this.host.grab((across, down) => { pull.gone += outward(camera, out, across, down); });
    this.editor.pulling(null);
  };

  private readonly up = (event: MouseEvent) => {
    if (event.button !== 0 || !this.pull) return;
    // The last of the travel may not have been drawn yet.
    this.step();
    const { pull } = this;
    if (!pull) return;
    if (pull.sizeMm === pull.fromMm) return this.drop(null);
    this.letGo();
    this.editor.edit(pull.wallId, pull.sizeMm);
  };

  private readonly key = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    if (this.pull) {
      if (event.code !== "Escape") return;
      // Esc lets go of the wall. The next one leaves the walk.
      event.preventDefault();
      event.stopImmediatePropagation();
      return this.cancel();
    }
    if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
    const { code } = event;
    const way = code === "Minus" || code === "NumpadSubtract" ? -1 : code === "Equal" || code === "NumpadAdd" ? 1 : 0;
    const touch = way ? this.host.touched() : null;
    if (!touch) return;
    event.preventDefault();
    if (!event.repeat) this.editor.edit(touch.wallId, touch.thicknessMm + way * WALL_STEP_MM);
  };

  /** A browser takes Esc for itself while it holds the pointer, and gives the pointer back. */
  private readonly lock = () => {
    if (this.pull?.locked && document.pointerLockElement !== this.host.canvas) this.cancel();
  };

  private readonly lost = () => {
    if (this.pull) this.cancel();
  };

  private cancel(): void {
    this.drop("Left as it was.");
  }

  private drop(why: string | null): void {
    this.letGo();
    this.editor.dropped(why);
  }

  private letGo(): void {
    this.pull = null;
    this.host.grab(null);
    this.host.propose(null);
  }

  dispose(): void {
    if (this.pull) this.letGo();
    window.removeEventListener("keydown", this.key, true);
    window.removeEventListener("mouseup", this.up, true);
    window.removeEventListener("blur", this.lost);
    document.removeEventListener("pointerlockchange", this.lock);
    this.host.canvas.removeEventListener("mousedown", this.down);
  }
}
