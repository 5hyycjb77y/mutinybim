// SPDX-License-Identifier: Apache-2.0
import type { ModelState } from "@permitzip/bim-kernel";
import type { CircuitMap } from "./circuits";
import { House } from "./house";
import { checkScheme, referenceHeat, type Evidence } from "./scheme-checks";
import { stageScheme, type FurnishBridge, type StagedScheme } from "./scheme-stage";
import { SelectorError } from "./scheme-selectors";
import { forkScheme, galleryKey, localScheme, readGallery, starterSchemes, writeGallery, type Scheme } from "./schemes";
import type { Saved } from "./store";

type Tape = Saved["appliedTape"];
type Prepared = StagedScheme & { evidence?: Evidence; changed?: boolean };
type Original = { state: ModelState; tape?: Tape };
type Edited = Original & { design: Scheme };
export type SavedComparison = { active?: Scheme; home?: Original; changed: boolean; edits?: Edited[] };
type Context = {
  house: House;
  base: ModelState;
  circuits(): CircuitMap;
  furnish?: FurnishBridge;
  storage(): Pick<Storage, "getItem" | "setItem">;
  tape(): Tape;
  setTape(value: Tape): void;
  prior?: SavedComparison;
};

/** Precompute only on demand and between frames. No kernel checks or view changes in render().
 * Entries are scoped to one baseline. Only manual adjustments need extra local model
 * copies. Rebuild untouched alternatives from their recipes and discard old evidence. */
export class SchemeSession {
  private readonly context: Context;
  private readonly prepared = new Map<string, Prepared>();
  private readonly failed = new Map<string, string>();
  private readonly revisions = new WeakMap<ModelState, { scheme?: Scheme; changed: boolean; tape?: Tape }>();
  private custom: Scheme[] = [];
  private home: Original;
  private reference?: number | null;
  private listeners = new Set<() => void>();
  active?: Scheme;
  notice = "";
  cursor = 0;

  constructor(context: Context) {
    this.context = context;
    const { house, prior } = context;
    this.home = { state: house.raw, tape: context.tape() };
    try { this.custom = readGallery(context.storage().getItem(galleryKey)); }
    catch { this.notice = "Saved choices could not be read. The starter designs are available."; }
    for (const row of prior?.edits ?? []) {
      const valid = localScheme.safeParse(row.design);
      if (!valid.success || !row.state?.elements || !Array.isArray(row.state.connections)) continue;
      const scheme = this.list.find(s => s.name === valid.data.name && JSON.stringify(s.edits) === JSON.stringify(valid.data.edits));
      if (!scheme) continue;
      this.prepared.set(scheme.name, { state: row.state, cautions: ["Restored edits. Verify fit, structure and services."], changed: true });
      this.revisions.set(row.state, { scheme, tape: row.tape, changed: true });
    }
    const restored = localScheme.safeParse(prior?.active);
    if (prior?.home?.state?.elements && Array.isArray(prior.home.state.connections) && restored.success) {
      const found = this.list.find(s => s.name === restored.data.name && JSON.stringify(s.edits) === JSON.stringify(restored.data.edits));
      if (found) {
        this.active = found;
        this.home = prior.home;
        this.revisions.set(this.home.state, { tape: this.home.tape, changed: false });
        this.cursor = this.list.indexOf(found);
        this.prepared.set(found.name, { state: house.raw, cautions: ["Restored working copy. Verify fit, structure and services."], changed: prior.changed });
      }
    }
    this.revisions.set(house.raw, { scheme: this.active, changed: prior?.changed ?? false, tape: context.tape() });
  }

  get list() { return [...starterSchemes, ...this.custom]; }
  get current() { return this.list[this.cursor]; }
  get saved(): SavedComparison | undefined {
    const edits: Edited[] = [];
    for (const design of this.list) {
      const item = this.get(design);
      if (item?.changed && design !== this.active) {
        edits.push({ design, state: item.state, tape: this.revisions.get(item.state)?.tape });
      }
    }
    if (this.active) return { active: this.active, home: this.home, changed: !!this.get(this.active)?.changed, edits };
    return edits.length ? { changed: false, edits } : undefined;
  }
  get(scheme: Scheme) { return this.prepared.get(scheme.name); }
  problem(scheme: Scheme) { return this.failed.get(scheme.name); }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  refresh() { this.listeners.forEach(fn => fn()); }
  browse(index: number) { this.cursor = (index + this.list.length) % this.list.length; this.refresh(); }

  fork(parent: Scheme, name: string) {
    const copy = forkScheme(parent, name, this.list);
    const list = [...this.custom, copy];
    writeGallery(this.context.storage(), list);
    this.custom = list;
    this.notice = "Saved in this browser.";
    this.browse(this.list.length - 1);
    return copy;
  }

  prepare(scheme: Scheme): Prepared | undefined {
    if (this.problem(scheme)) return;
    const { base, furnish, circuits } = this.context;
    let p = this.get(scheme);
    if (!p) {
      try {
        p = stageScheme(base, scheme, furnish);
        this.prepared.set(scheme.name, p);
        this.revisions.set(p.state, { scheme, changed: false });
      } catch (err) {
        this.failed.set(scheme.name, err instanceof SelectorError ? err.message : "Could not build this choice on the current house.");
        this.refresh();
        return;
      }
    }
    if (!p.evidence) {
      if (furnish && !p.halos) {
        // The furniture adapter only accepts detached houses, including after edits or reload.
        const check = { action: "checks" as const, house: new House(p.state), result: undefined as StagedScheme["halos"] };
        furnish(check);
        p.halos = check.result;
      }
      if (this.reference === undefined) this.reference = referenceHeat(base);
      try { p.evidence = checkScheme(p.state, circuits(), this.reference, p.halos); }
      catch { p.evidence = {}; }
      this.refresh();
    }
    return p;
  }

  select(scheme?: Scheme) {
    const { house, tape } = this.context;
    const target = scheme ? this.prepare(scheme) : this.home;
    if (!target || house.raw === target.state) return false;
    if (!this.active) {
      this.home = { state: house.raw, tape: tape() };
      this.revisions.set(house.raw, { tape: tape(), changed: false });
    }
    house.take(target.state, "compare scheme");
    return true;
  }

  /** Call before the app redraws. Object identity distinguishes two branches at the same numerical revision. */
  changed(reason: string) {
    const { house, tape, setTape } = this.context;
    const state = house.raw, known = this.revisions.get(state);
    if (reason === "start over" || reason === "load the new house" || reason === "open file") this.prepared.clear();
    if (known) {
      this.active = known.scheme;
      setTape(known.tape);
    } else if (reason === "undo" || reason === "redo" || reason === "open file" || !house.canUndo()) {
      this.active = undefined;
    }
    if (!this.active) {
      this.home = { state, tape: tape() };
    } else {
      const entry = this.get(this.active);
      if (!entry || entry.state !== state) {
        this.prepared.set(this.active.name, {
          state, cautions: entry?.cautions ?? [], changed: known?.changed ?? true,
        });
      }
      this.cursor = this.list.indexOf(this.active);
    }
    this.revisions.set(state, { scheme: this.active, changed: !!this.active && !!this.get(this.active)?.changed, tape: tape() });
    this.refresh();
  }

  invalidateCircuits() {
    this.prepared.forEach(p => { p.evidence = undefined; });
    this.refresh();
  }
}
