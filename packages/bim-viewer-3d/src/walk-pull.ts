import { isTyping } from "./walk-keys";
import type { WallTouch } from "./walk-wrist";

/** What + and − add to a wall or take off it (mm). */
export const WALL_STEP_MM = 10;

/** What a change to a wall asks of the page. The walk works out a size and edits nothing: whoever may edit the model lends it this. */
export interface WallEditor {
  /** They settled on this size: make it one edit, or tell them why not. */
  edit(wallId: string, thicknessMm: number): void;
}

export interface WallPullHost {
  /** The wall under their finger. Null in a game, on a ride and wherever something else wants the hands. */
  touched(): WallTouch | null;
}

/** Changes the wall under a walker's finger: + and − by one step. */
export class WallPull {
  constructor(private readonly host: WallPullHost, private readonly editor: WallEditor) {
    window.addEventListener("keydown", this.key, true);
  }

  private readonly key = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
    const { code } = event;
    const way = code === "Minus" || code === "NumpadSubtract" ? -1 : code === "Equal" || code === "NumpadAdd" ? 1 : 0;
    const touch = way ? this.host.touched() : null;
    if (!touch) return;
    event.preventDefault();
    if (!event.repeat) this.editor.edit(touch.wallId, touch.thicknessMm + way * WALL_STEP_MM);
  };

  dispose(): void {
    window.removeEventListener("keydown", this.key, true);
  }
}
