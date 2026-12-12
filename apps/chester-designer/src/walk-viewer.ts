import { ModelViewer3D } from "@permitzip/bim-viewer-3d";

/** A host walk uses the viewer's exclusive camera-motion API. Preserve its ordinary walk
 * signals for existing cards and the roof toggle, without running a second input loop. */
export class ChesterViewer extends ModelViewer3D {
  private stopVisit?: () => void;
  private readonly visitListeners = new Set<(on: boolean) => void>();
  afterDraw?: () => void;

  override setAuthored(...args: Parameters<ModelViewer3D["setAuthored"]>) {
    super.setAuthored(...args);
    this.afterDraw?.();
  }
  override gameWalking() { return !!this.stopVisit || super.gameWalking(); }
  override setGameWalk(on: boolean) {
    if (!this.stopVisit) super.setGameWalk(on);
    else if (!on) this.stopVisit();
  }
  override onGameWalkChange(listener: (on: boolean) => void) {
    const off = super.onGameWalkChange(listener);
    this.visitListeners.add(listener);
    return () => { this.visitListeners.delete(listener); off(); };
  }
  visiting(stop?: () => void) {
    this.stopVisit = stop;
    for (const listener of this.visitListeners) listener(!!stop);
  }
}
