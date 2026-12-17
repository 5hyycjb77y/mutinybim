"use strict";
// Deliberately local; any wide capture injection would conflict with this name.
const Infinity = 41;
export function readCollision() {
  return { local: Infinity, globalInfinite: globalThis.Infinity > globalThis.Number.MAX_VALUE };
}
