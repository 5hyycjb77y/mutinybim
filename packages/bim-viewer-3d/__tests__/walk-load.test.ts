/**
 * @jest-environment node
 *
 * Sheet G-444's forklift lifting loads while walking, with Moves asked what
 * the forks and the load meet. Distances are worked by hand from the drawn
 * boxes: the fork tips are 2,000 ahead of the truck's middle, the carriage's
 * face 930 ahead, the fork tops 95 up and a pallet's underside 110 up.
 */
import * as THREE from "three";
import { asElementId, DEFAULT_SETTINGS, elementsOfKind, executeCommand, partDefinition, setPartMeshProvider, withUpgradePolicy, type Command, type ModelState, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { MeshCache } from "@permitzip/bim-geometry";
import { openDrive } from "@permitzip/bim-moves";
import { presenceSchema, type WalkState } from "@permitzip/bim-sync";
import { showcaseDrivablePartsSheet } from "../../bim-first-party/src/seed/showcase-drivable-parts";
import { nodeManifoldEngine } from "../../bim-geometry/testing/node-manifold";
import { GameWalkController } from "../src/game-walk";
import { DEFAULT_ELEVATIONS, elementSolids, partBodySolids, partPlace, type Solid } from "../src/native-geometry";
import { WalkPlay, type WalkPlayHost } from "../src/walk-play";

beforeAll(async () => {
  setPartMeshProvider(new MeshCache(await nodeManifoldEngine()));
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  Object.defineProperty(globalThis, "Element", { value: class {}, configurable: true });
});
const running: (() => void)[] = [];
const stopAll = () => { for (const stop of running.splice(0)) stop(); };
afterEach(stopAll);
afterAll(() => {
  setPartMeshProvider(null);
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "Element");
});

const placed = showcaseDrivablePartsSheet();
const typeIn = (mark: string): PartTypeDefinition => {
  for (const c of placed) if (c.type === "place_part" && c.mark === mark && c.partType) return c.partType;
  throw new Error(`${mark} should bring its type`);
};
const PALLET = typeIn("LOAD-1");
type Triple = readonly [number, number, number];
const boxes = (name: string, geometry: readonly (readonly [Triple, Triple])[], behaviors: readonly object[] = []) => partDefinition("Test", {
  typeName: name, category: "generic", typeParams: [], typeValues: {}, instanceParams: [], connectors: [], symbol: [{ kind: "rect", center: [0, 0], size: [500, 500] }], tagFields: ["mark"], source: { kind: "builtin", libraryVersion: "test" },
  geometry: geometry.map(([center, size]) => ({ kind: "box" as const, center: [...center] as [number, number, number], size: [...size] as [number, number, number] })), ...(behaviors.length ? { behaviors: behaviors as never } : {}),
});
/** Drawn as plain boxes, with no solid model. */
const CRATE = boxes("Crate", [[[-500, 0, 55], [100, 1000, 110]], [[500, 0, 55], [100, 1000, 110]], [[0, 0, 560], [1200, 1000, 900]]], [{ kind: "load" }]);
const POST = boxes("Post", [[[0, 0, 1500], [100, 100, 3000]]]);
/** 1,180 apart: enough for the truck, and not for a load of 1,200. */
const GAP = { LEFT: { at: [-640, -3000] as const, type: POST }, RIGHT: { at: [640, -3000] as const, type: POST } };
/** 1,600 wide, so forks well to one side of its middle still miss its runners. */
const WIDE = boxes("Wide crate", [[[-700, 0, 55], [100, 1000, 110]], [[700, 0, 55], [100, 1000, 110]], [[0, 0, 560], [1600, 1000, 900]]], [{ kind: "load" }]);
/** A drum on runners: round, so Moves only bounds it. */
const DRUM = partDefinition("Test", { ...boxes("Drum", [[[-500, 0, 55], [100, 1000, 110]], [[500, 0, 55], [100, 1000, 110]]], [{ kind: "load" }]), geometry: [{ kind: "cylinder", axis: "z", center: [0, 0, 560], radius: 600, height: 900 }] } as never);

/** A block drawn in a way Moves doesn't read, so only the look around finds it. */
const unread = (name: string, w: number, d: number, z: number, height: number) => partDefinition("Test", { ...boxes(name, []), geometry: [{ kind: "extrusion", profile: [[-w, -d], [w, -d], [w, d], [-w, d]], z, height }] });

function meshOf(solid: Solid): THREE.Mesh {
  const geometry = solid.mesh ? new THREE.BufferGeometry() : solid.vertical ? new THREE.CylinderGeometry(solid.size[1] / 2, solid.size[1] / 2, solid.size[0], 24) : new THREE.BoxGeometry(...solid.size);
  if (solid.mesh) {
    geometry.setAttribute("position", new THREE.BufferAttribute(solid.mesh.positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(solid.mesh.indices, 1));
  }
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.position.set(...solid.center);
  mesh.rotation.y = solid.yaw;
  mesh.userData.elementId = solid.elementId;
  return mesh;
}

type Key = "W" | "A" | "S" | "D" | "R" | "F" | "T" | "G" | "Space";
interface Thing { readonly at: readonly [number, number, number?]; readonly type: PartTypeDefinition; readonly deg?: number }
/** The forklift at the origin facing +y with someone in it, and things placed round it. */
function yard(things: Record<string, Thing>, { guarded = true, ride = true, floorHalf = 40, slopeDeg = 0 }: { guarded?: boolean; ride?: boolean; floorHalf?: number; slopeDeg?: number } = {}) {
  stopAll();
  let model: ModelState = { modelId: "walk-load", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const run = (command: Command) => {
    const result = withUpgradePolicy(() => true, () => executeCommand(model, command));
    if (!result.ok) throw new Error(result.error.message);
    model = result.model;
  };
  run({ type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 });
  run({ type: "place_part", partId: "truck", typeId: "truck-type", partType: typeIn("TRUCK-1"), levelId: "L1", position: { x: 0, y: 0 }, mark: "TRUCK-1" });
  for (const [mark, { at: [x, y, z = 0], type, deg = 0 }] of Object.entries(things)) run({ type: "place_part", partId: mark.toLowerCase(), typeId: `${mark}-type`, partType: type, levelId: "L1", position: { x, y }, offsetMm: z, rotationDeg: deg, mark });

  const still = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(80, 0.1, 2 * floorHalf), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  floor.position.y = -0.05;
  floor.rotation.x = THREE.MathUtils.degToRad(slopeDeg);
  floor.updateMatrixWorld(true);
  const draw = () => { still.clear(); for (const part of elementsOfKind(model.elements, "part")) for (const solid of elementSolids(part, DEFAULT_ELEVATIONS, model)) still.add(meshOf(solid)); };
  draw();
  let checked: { model: ModelState; check: ReturnType<typeof openDrive> } | null = null;
  let asked = 0;
  const people: { id: string; feet: THREE.Vector3 }[] = [];
  const guard: Pick<WalkPlayHost, "driveCheck" | "drawnNear" | "nameOf"> = {
    driveCheck: (id) => { asked++; if (checked?.model !== model) checked = { model, check: openDrive(model, id) }; return checked.check; },
    drawnNear: () => still.children.filter((o) => o.visible).map((o) => String(o.userData.elementId)),
    nameOf: (id) => { const e = model.elements[asElementId(id)]; return e?.kind === "part" ? e.mark : id; },
  };
  const play = new WalkPlay({
    part: (id) => {
      const part = model.elements[asElementId(id)], type = part?.kind === "part" ? model.elements[part.typeId] : undefined;
      return part?.kind === "part" && type?.kind === "part_type" ? { part, definition: type.definition } : null;
    },
    partIds: () => elementsOfKind(model.elements, "part").map((part) => part.id),
    partIdOf: (hit) => { const id: unknown = hit.object.userData.elementId; return typeof id === "string" ? id : null; },
    solids: (part) => partBodySolids(part, DEFAULT_ELEVATIONS, model),
    whole: (part) => elementSolids(part, DEFAULT_ELEVATIONS, model).map((solid) => ({ bodyId: part.id, solid })),
    placed: (part) => { const at = meshOf(partPlace(part, DEFAULT_ELEVATIONS, model)); at.updateMatrix(); return at.matrix; },
    mesh: ({ solid }) => meshOf(solid),
    hide: (id) => still.children.filter((o) => o.visible && o.userData.elementId === id).map((o) => { o.visible = false; return () => { o.visible = true; }; }),
    settled: () => undefined,
    people: () => people as never,
    ...(guarded ? guard : {}),
  });
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(-1.8, 1.65, 0.3);
  camera.lookAt(0, 0.9, 0.3);
  const walk = new GameWalkController();
  walk.start(camera, null, () => [still, floor]);
  running.push(() => { play.stop(); walk.stop(); });
  const press = (type: "keydown" | "keyup", key: Key) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code: key === "Space" ? key : `Key${key}`, key }));
  const frame = () => { walk.step(1 / 60); play.step(1 / 60, walk, camera); };
  const tick = (seconds: number, ...keys: Key[]) => {
    for (const key of keys) press("keydown", key);
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) frame();
    for (const key of keys) press("keyup", key);
  };
  tick(0.1);
  if (ride) {
    play.use(walk, camera);
    if (!play.driving()) throw new Error("someone should be driving");
    tick(0.6);
  }
  const pose = () => play.said()?.drive?.pose ?? { xMm: NaN, yMm: NaN, headingDeg: NaN };
  /** The box round a part as it is drawn now, millimetres: along, up and ahead (the building's x, z and y). */
  const drawn = (id: string) => {
    const box = new THREE.Box3();
    for (const root of [still, play.root]) for (const o of root.children) if (o.visible && o.userData.elementId === id) { o.updateMatrixWorld(true); box.expandByObject(o); }
    const mm = (n: number) => Math.round(n * 1e4) / 10 + 0;
    return { x: [mm(box.min.x), mm(box.max.x)], z: [mm(box.min.y), mm(box.max.y)], y: [mm(-box.max.z), mm(-box.min.z)] };
  };
  /** Drive to just this far ahead, slowing in time to stop there. */
  const to = (xMm: number) => {
    let last = pose().xMm;
    for (let i = 0; i < 3000; i++) {
      const now = pose().xMm, left = xMm - now, speed = (now - last) * 60;
      if (Math.abs(left) < 2 && Math.abs(speed) < 60) break;
      last = now;
      const wanted = Math.sign(left) * Math.min(3000, 0.7 * Math.sqrt(6000 * Math.abs(left)));
      tick(1 / 60, Math.abs(speed) > Math.abs(wanted) ? "Space" : left > 0 ? "W" : "S");
    }
    tick(0.6, "Space");
  };
  return {
    play, walk, camera, tick, to, pose, drawn, people, asks: () => asked, model: () => model,
    says: () => play.current()?.text ?? null, name: () => play.current()?.name ?? "",
    change: (id: string, to: { x?: number; y?: number } | null) => {
      const part = model.elements[asElementId(id)];
      if (part?.kind !== "part") throw new Error(`${id} should be a part`);
      const { [id]: _, ...rest } = model.elements as Record<string, typeof part>;
      model = { ...model, elements: (to ? { ...rest, [id]: { ...part, position: { ...part.position, ...to } } } : rest) as ModelState["elements"] };
      draw(); walk.invalidateColliders(); play.redraw(walk);
    },
    leave: () => { play.stop(); walk.stop(); },
  };
}

/** One pallet with its near face 3,500 ahead: the forks are 85% through at 2,350, and its face meets the carriage at 2,570. */
const ONE = { "LOAD-1": { at: [0, 4000] as const, type: PALLET } };

describe("picking a load up", () => {
  it.each([["a solid model", PALLET], ["plain boxes", CRATE]])("lifts one drawn as %s with the forks, with no jump, and edits nothing", (_, type) => {
    const y = yard({ "LOAD-1": { at: [0, 4000], type } });
    y.to(2350);
    const before = y.model(), was = y.drawn("load-1");
    expect(was).toEqual({ x: [-600, 600], z: [0, 1010], y: [3500, 4500] });
    let low = 0;
    for (let i = 0; i < 40; i++) {
      y.tick(1 / 60, "R");
      const { z: [z = NaN], x, y: along } = y.drawn("load-1");
      const lift = Number(y.play.said()?.drive?.controls?.lift ?? 0);
      // Its underside is 15 above the fork tops as it stands, and on them from there up.
      expect(z).toBeCloseTo(Math.max(0, lift - 15), 0);
      expect(z).toBeGreaterThanOrEqual(low - 0.11);
      expect([x, along]).toEqual([was.x, was.y]);
      low = z;
    }
    expect(low).toBeGreaterThan(400);
    expect(y.name()).toContain("Forklift with LOAD-1");
    expect(y.model()).toBe(before);
  });

  it("goes along with the truck, turns with it and tilts with its mast", () => {
    const y = yard(ONE);
    y.to(2350);
    const from = y.pose().xMm;
    y.tick(1, "R");
    y.to(500);
    expect(y.drawn("load-1").y[0]).toBeCloseTo(3500 + y.pose().xMm - from, 0);
    const level = y.drawn("load-1").z;
    y.tick(0.5, "T");
    const tilted = y.drawn("load-1").z;
    // It is ahead of the hinge, so all of it comes up.
    expect(tilted[0]).toBeGreaterThan((level[0] ?? NaN) + 25);
    y.tick(1, "W", "A");
    expect(y.pose().headingDeg).toBeGreaterThan(20);
    expect(y.drawn("load-1").x[0]).toBeLessThan(-1000);
  });

  it("leaves one the forks are only half under, and says how far in they need to be", () => {
    const y = yard(ONE);
    y.to(1950);
    y.tick(1, "R");
    expect(y.says()).toBe("Get off · Go further in to lift LOAD-1: the forks need to be 67% of the way under");
    expect(y.drawn("load-1").z).toEqual([0, 1010]);
    // The forks stop at its underside.
    expect(y.play.said()?.drive?.controls?.lift).toBeCloseTo(15, 1);
    y.tick(0.2, "F");
    y.to(2350);
    y.tick(0.5, "R");
    expect(y.drawn("load-1").z[0]).toBeGreaterThan(200);
  });

  it("leaves one that is too heavy, skewed or off to one side, with the reason", () => {
    const said = (thing: Partial<Thing>) => { const y = yard({ "LOAD-1": { at: [0, 4000], type: CRATE, ...thing } }); y.to(2350); const was = y.drawn("load-1"); y.tick(0.6, "R"); expect(y.drawn("load-1")).toEqual(was); return y.says(); };
    const heavy = { ...CRATE, behaviors: [{ kind: "load", massKg: 3400 }] } as PartTypeDefinition;
    expect(said({ type: heavy })).toBe("Get off · LOAD-1 weighs 3,400 kg, and this lifts 2,000 kg");
    expect(said({ deg: 8 })).toBe("Get off · Face LOAD-1 squarely to lift it");
    expect(said({ type: DRUM })).toBe("Get off · Moves can't read LOAD-1 exactly, so it stays where it is");
    expect(said({ at: [160, 4000], type: WIDE })).toBe("Get off · The forks aren't under the middle of LOAD-1");
  });

  it("lifts nothing without Moves, since nothing could say what the load would meet", () => {
    const y = yard(ONE, { guarded: false });
    y.to(2350);
    y.tick(0.6, "R");
    expect(y.drawn("load-1").z).toEqual([0, 1010]);
  });

  it("lifts nothing from a slope, where Moves can't answer for it", () => {
    const y = yard(ONE, { slopeDeg: 0.15 });
    y.to(2350);
    y.tick(0.6, "R");
    expect(y.says()).toBe("Get off · Drive onto level floor to lift LOAD-1");
    expect(y.drawn("load-1").z).toEqual([0, 1010]);
  });

  it("leaves one that someone stands on, or that has something on it Moves can't read", () => {
    const y = yard({ "LOAD-1": { at: [0, 4000], type: CRATE } });
    y.to(2350);
    y.people.push({ id: "ann", feet: new THREE.Vector3(0.3, 1.01, -4.2) });
    y.tick(0.6, "R");
    expect(y.says()).toBe("Get off · Something is on top of LOAD-1");
    expect(y.drawn("load-1").z).toEqual([0, 1010]);

    const lid = yard({ "LOAD-1": { at: [0, 4000], type: CRATE }, "LID-1": { at: [0, 4000], type: unread("Lid", 500, 400, 1010, 60) } });
    lid.to(2350);
    lid.tick(0.6, "R");
    expect(lid.says()).toBe("Get off · LID-1 is on top of LOAD-1");
    expect(lid.drawn("load-1").z).toEqual([0, 1010]);
  });

  it("asks no more of Moves on a drive with loads about than on one without", () => {
    const cost = (things: Record<string, Thing>) => { const y = yard(things); const from = y.asks(); y.tick(1, "W"); return y.asks() - from; };
    expect(cost({ "LOAD-1": { at: [9000, 4000], type: PALLET } })).toBe(cost({}));
  });
});

describe("driving with one", () => {
  it("is stopped by the load where the empty truck goes on, and names it", () => {
    // Backward to a gap 1,180 wide whose near face is 2,950 behind.
    const empty = yard(GAP);
    empty.tick(3, "S");
    expect(empty.pose().xMm).toBeLessThan(-5000);
    expect(empty.says()).toBeNull();

    const y = yard({ ...ONE, ...GAP });
    y.to(2350);
    const from = y.pose().xMm;
    y.tick(0.5, "R");
    y.tick(5, "S");
    // The load's near face was 3,500 ahead with the truck at `from`, and the posts' far face is at -2,950.
    expect(y.pose().xMm).toBeCloseTo(from - 6450, 0);
    expect(y.says()).toBe(`Get off · LOAD-1 meets ${y.says()?.includes("LEFT") ? "LEFT" : "RIGHT"}, ${Math.round(6450 - from).toLocaleString("en-US")} mm from where it was placed`);
  });

  it("stops going up where the load meets what is over it", () => {
    const roof = boxes("Roof", [[[0, 0, 2100], [3000, 2000, 200]]]);
    const y = yard({ ...ONE, ROOF: { at: [0, 5200], type: roof } });
    y.to(2350);
    y.tick(3, "R");
    // Its underside is at 2,000, and the load is 1,010 high.
    expect(y.drawn("load-1").z[0]).toBeCloseTo(990, 0);
    expect(y.says()).toBe("Get off · LOAD-1 meets ROOF");
  });

  it("stops going up under what Moves can't read: G-444's deck, a thin ceiling, a pipe and a sprinkler", () => {
    const over: readonly (readonly [string, PartTypeDefinition, number, "mast" | "load"])[] = [
      ["DECK-1", typeIn("DECK-1"), 2750, "mast"], ["CEILING-1", unread("Ceiling", 3000, 3000, 2600, 50), 2600, "mast"],
      ["PIPE-1", unread("Pipe", 3000, 20, 2400, 40), 2400, "load"], ["HEAD-1", unread("Sprinkler", 15, 15, 2300, 60), 2300, "load"],
      ["LOW-1", unread("Low deck", 900, 480, 1900, 100), 1900, "load"],
    ];
    for (const [mark, type, under, first] of over) {
      const y = yard({ ...ONE, [mark]: { at: [mark === "HEAD-1" ? 230 : 0, 4000], type } });
      y.to(2350);
      y.tick(6, "R");
      // The deck and the ceiling are over its mast too, which starts 1,100 higher and gets there first.
      const top = y.drawn(first === "mast" ? "truck" : "load-1").z[1] ?? NaN;
      expect(y.drawn("load-1").z[1]).toBeLessThan(under);
      expect(top).toBeLessThan(under);
      // One frame lifts it 11.7.
      expect(top).toBeGreaterThan(under - 12);
      expect(y.says()).toBe(`Get off · Stopped under ${mark}`);
      y.tick(6, "F"); y.tick(0.3);
      expect(y.says()).toBe("Get off · LOAD-1 is down");
      expect(y.drawn("load-1").z).toEqual([0, 1010]);
    }
  });

  it("is stopped by the load at a pipe, a duct or a hanging post Moves can't read, where the empty truck goes on", () => {
    // The load's far face is 3,630 ahead of the truck and 600 to each side. The truck is 588 wide only up to 620 high, and 515 above.
    const hanging = { at: [575, -3000] as const, type: unread("Hanger", 15, 15, 1000, 1000) };
    const empty = yard({ "POST-1": hanging });
    empty.tick(3, "S");
    expect(empty.pose().xMm).toBeLessThan(-5000);
    for (const [thing, up, face] of [[hanging, 1.4, -2985], ...[2400, 2600].map((z) => [{ at: [0, -3000] as const, type: unread("Pipe", 3000, 50, z, 100) }, 2.6, -2950] as const), [{ at: [0, -3000] as const, type: unread("Duct", 3000, 150, 2900, 300) }, 2.9, -2850]] as const) {
      const y = yard({ ...ONE, "POST-1": thing });
      y.to(2350);
      y.tick(up, "R");
      y.tick(5, "S");
      // What only the look around finds may be 20 in.
      expect(y.drawn("load-1").y[0]).toBeGreaterThan(face - 21);
      expect(y.says()).toBe("Get off · Stopped at POST-1. Moves can't say exactly where they touch");
    }
  });

  it("stops the load short of someone the truck itself would pass", () => {
    const LONG = boxes("Long crate", [[[-500, 0, 55], [100, 1000, 110]], [[500, 0, 55], [100, 1000, 110]], [[0, 0, 560], [3600, 1000, 900]]], [{ kind: "load" }]);
    const beside = { id: "ann", feet: new THREE.Vector3(1.4, 0, 3) };
    const empty = yard({});
    empty.people.push(beside);
    empty.tick(4, "S");
    expect(empty.pose().xMm).toBeLessThan(-6000);
    const y = yard({ "LOAD-1": { at: [0, 4000], type: LONG } });
    y.to(2350);
    y.tick(0.4, "R");
    y.people.push(beside);
    y.tick(5, "S");
    // They stand 3,000 behind where it started, and need 250 round them.
    expect(y.drawn("load-1").y[0]).toBeGreaterThan(-2760);
    expect(y.drawn("load-1").y[0]).toBeLessThan(-2600);
  });

  it("doesn't come down on someone", () => {
    const y = yard(ONE);
    y.to(2350);
    y.tick(2.8, "R");
    y.people.push({ id: "ann", feet: new THREE.Vector3(0, 0, -4) });
    y.tick(3, "F");
    expect(y.drawn("load-1").z[0]).toBeGreaterThan(1500);
    y.people.length = 0;
    y.tick(3, "F");
    expect(y.drawn("load-1").z[0]).toBe(0);
  });
});

describe("setting one down", () => {
  it("leaves it where it came down, in the way of the truck from then on", () => {
    const y = yard(ONE);
    y.to(2350);
    const from = y.pose().xMm;
    y.tick(0.5, "R");
    y.to(500);
    const at = 3500 + y.pose().xMm - from;
    y.tick(1, "F");
    y.tick(0.3);
    expect(y.says()).toBe("Get off · LOAD-1 is down");
    expect(y.name()).not.toContain("with LOAD-1");
    const down = y.drawn("load-1");
    expect(down.z).toEqual([0, 1010]);
    expect(down.y[0]).toBeCloseTo(at, 0);
    // Out backward, then ahead again: the carriage, 930 ahead, meets its face.
    y.tick(1.2, "S"); y.tick(1, "Space");
    expect(y.pose().xMm).toBeLessThan(-1000);
    expect(y.drawn("load-1")).toEqual(down);
    y.tick(4, "W");
    expect(y.pose().xMm).toBeCloseTo(at - 930, 0);
    expect(y.says()).toContain("Carriage meets LOAD-1");
    // And it can be lifted again.
    y.tick(0.3, "R");
    expect(y.drawn("load-1").z[0]).toBeGreaterThan(100);
  });

  it("stands upright from forks a little off level, on a flat floor", () => {
    for (const [key, frames] of [["T", 1], ["T", 3], ["T", 6], ["G", 1], ["G", 3], ["G", 6]] as const) {
      const y = yard({ "LOAD-1": { at: [0, 4000], type: CRATE } });
      y.to(2350);
      y.tick(0.5, "R");
      y.tick(frames / 60, key);
      expect(Math.abs(Number(y.play.said()?.drive?.controls?.tilt))).toBeCloseTo((8 * frames) / 60, 3);
      y.tick(1.5, "F"); y.tick(0.4);
      expect(y.says()).toBe("Get off · LOAD-1 is down");
      expect(y.drawn("load-1").z).toEqual([0, 1010]);
    }
  });

  it("stacks on another, takes the top one off again, and won't take the bottom one first", () => {
    const y = yard({ "LOAD-1": { at: [0, 4000], type: CRATE }, "LOAD-2": { at: [0, 7000], type: CRATE } });
    y.to(2350);
    y.tick(1.8, "R");
    expect(y.drawn("load-1").z[0]).toBeGreaterThan(1100);
    y.to(5350);
    y.tick(1, "F"); y.tick(0.3);
    expect(y.says()).toBe("Get off · LOAD-1 is down");
    expect(y.drawn("load-1").z).toEqual([1010, 2020]);
    y.to(2500);
    expect(y.drawn("load-1").z).toEqual([1010, 2020]);
    y.tick(3, "F");
    y.to(5350);
    y.tick(0.5, "R");
    expect(y.says()).toBe("Get off · LOAD-1 is on top of LOAD-2");
    expect(y.drawn("load-2").z).toEqual([0, 1010]);
    y.tick(0.2, "F");
    y.to(2500);
    y.tick(1.44, "R");
    y.to(5350);
    y.tick(0.6, "R");
    expect(y.name()).toContain("with LOAD-1");
    expect(y.drawn("load-1").z[0]).toBeGreaterThan(1050);
    expect(y.drawn("load-2").z).toEqual([0, 1010]);
  });

  it("isn't left hanging over an edge or leaning", () => {
    // The floor ends 6,000 ahead.
    const y = yard(ONE, { floorHalf: 6 });
    y.to(2350);
    y.tick(0.5, "R");
    // Its far edge is 6,130 ahead, and the forks' tips are 5,980.
    y.to(3980);
    y.tick(1, "F");
    expect(y.says()).toBe("Get off · There isn't floor under all of LOAD-1 here");
    y.to(2000);
    y.tick(0.5, "R");
    y.tick(0.4, "G");
    y.tick(1.5, "F");
    expect(y.says()).toBe("Get off · Level the mast to set LOAD-1 down");
    expect(y.name()).toContain("with LOAD-1");
  });
});

describe("while it is on the forks", () => {
  const carrying = (more: Record<string, Thing> = {}) => { const y = yard({ ...ONE, ...more }); y.to(2350); y.tick(0.5, "R"); y.to(0); return y; };

  it("stays there through a change elsewhere, and goes home when its own place in the model does", () => {
    const y = carrying({ AWAY: { at: [9000, 0], type: POST } });
    const at = y.drawn("load-1");
    y.change("away", { x: 9500 });
    y.tick(0.1);
    expect(y.drawn("load-1")).toEqual(at);
    y.change("load-1", null);
    y.tick(0.1);
    expect(y.name()).not.toContain("LOAD-1");
    y.tick(0.5, "S");
    expect(y.pose().xMm).toBeLessThan(-100);
  });

  it("goes back to where the model has it when the truck is taken out", () => {
    const y = carrying();
    y.change("truck", null);
    y.tick(0.1);
    expect(y.play.driving()).toBeNull();
    expect(y.drawn("load-1")).toEqual({ x: [-600, 600], z: [0, 1010], y: [3500, 4500] });
  });

  it("goes back when they leave the walk", () => {
    const y = carrying();
    expect(y.play.drove("load-1")).toBe(true);
    y.leave();
    expect(y.play.drove("load-1")).toBe(false);
    expect(y.drawn("load-1")).toEqual({ x: [-600, 600], z: [0, 1010], y: [3500, 4500] });
  });

  it("stays on them when the driver gets off", () => {
    const y = carrying();
    const at = y.drawn("load-1");
    y.tick(0.5, "Space");
    y.play.use(y.walk, y.camera);
    expect(y.play.driving()).toBeNull();
    y.tick(0.3);
    expect(y.drawn("load-1")).toEqual(at);
  });
});

const ANA = { connection: "ana", name: "Ana" };
/** What arrives of a state after it goes out with a walker's pose. */
function wire(states: readonly (WalkState | undefined)[]): readonly WalkState[] {
  const walk = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, eyeHeight: 1.65, states: states.flatMap((s) => (s ? [s] : [])) };
  const { activity } = presenceSchema.parse(JSON.parse(JSON.stringify({ actor: { id: "ana", name: "Ana", kind: "human" }, activity: { kind: "idle", walk } })));
  return activity.kind === "idle" ? activity.walk?.states ?? [] : [];
}

describe("someone else's load", () => {
  /** What someone says who has it on the forks. */
  const yardSaid = (): WalkState => {
    const y = yard(ONE);
    y.to(2350); y.tick(0.5, "R");
    const said = y.play.said();
    if (!said) throw new Error("it should say so");
    return said;
  };

  it("is seen going with their truck and staying where they set it down, by who is there and who joins later", () => {
    const ana = yard(ONE);
    const said: (readonly WalkState[])[] = [];
    const go = (n: number, ...keys: Key[]) => { for (let i = 0; i < n; i++) { ana.tick(0.08, ...keys); said.push(wire([ana.play.said()])); } };
    ana.to(2350);
    go(8, "R"); go(12, "S"); go(8, "Space");
    const carried = ana.drawn("load-1"), up = said.length;
    go(12, "F"); go(4);
    const down = ana.drawn("load-1");
    const greeting = wire(ana.play.driveStates());

    const ben = yard(ONE, { ride: false });
    for (const [i, states] of said.entries()) {
      ben.play.hear(states, ANA);
      ben.tick(0.08);
      if (i !== up - 1) continue;
      ben.tick(0.5);
      const at = ben.drawn("load-1");
      for (const way of ["x", "y", "z"] as const) expect(at[way][0]).toBeCloseTo(carried[way][0] ?? NaN, 0);
    }
    ben.tick(0.5);
    expect(ben.drawn("load-1")).toEqual(down);

    const cat = yard(ONE, { ride: false });
    cat.play.hear(greeting, ANA);
    cat.tick(0.5);
    expect(cat.drawn("load-1")).toEqual(down);
  });

  it("is dropped by a page or hub that can't read it, and the truck still moves", () => {
    const ana = yard(ONE);
    ana.to(2350); ana.tick(0.5, "R"); ana.to(500);
    const said = ana.play.said();
    if (!said?.drive?.loads?.[0]) throw new Error("it should say so");
    const bent = { ...said, drive: { ...said.drive, loads: [{ ...said.drive.loads[0], at: said.drive.loads[0].at.map((n) => n * 2) }] } };
    const [heard] = wire([bent]);
    expect(heard?.drive).toMatchObject({ pose: said.drive.pose });
    expect(heard?.drive?.loads).toBeUndefined();
  });

  it("is solid to walk into and drive into where they left it, and gone from where it was", () => {
    const y = yard({ ...ONE, "ATRUCK": { at: [9000, 0], type: typeIn("TRUCK-1") } });
    const heard = y.play.said();
    if (!heard?.drive) throw new Error("it should say so");
    const near = (z: number) => y.walk.collidersNear(0, -z, 0.3).some((o) => new THREE.Box3().setFromObject(o).containsPoint(new THREE.Vector3(0, 0.5, -z)));
    expect([near(4), near(12)]).toEqual([true, false]);
    // Set down 8,000 further on.
    y.play.hear([{ ...heard, id: "atruck", value: 0, drive: { ...heard.drive, loads: [{ id: "load-1", at: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 12_000, 0, 1] }] } }], ANA);
    y.tick(0.4);
    expect([near(4), near(12)]).toEqual([false, true]);
    y.tick(5, "W");
    expect(y.says()).toBe("Get off · Carriage meets LOAD-1, 10,570 mm from where it was placed");
  });

  it("stays on one truck when two lift it at once: the one whose id comes first", () => {
    const y = yard({ ...ONE, "ATRUCK": { at: [9000, 0], type: typeIn("TRUCK-1") }, "ZTRUCK": { at: [-9000, 0], type: typeIn("TRUCK-1") } });
    y.to(2350); y.tick(0.5, "R");
    const mine = y.drawn("load-1"), said = y.play.said();
    if (!said) throw new Error("it should say so");
    y.play.hear([{ ...said, id: "ztruck" }], ANA);
    y.tick(0.4);
    expect(y.drawn("load-1")).toEqual(mine);
    y.play.hear([{ ...said, id: "atruck" }], { connection: "zoe", name: "Zoe" });
    y.tick(0.4);
    expect(y.name()).not.toContain("LOAD-1");
    expect(y.drawn("load-1").x[0]).toBeGreaterThan(8000);
  });

  it("is on that same truck for whoever watches, whichever they hear last, until its driver is gone", () => {
    // One walk has the keys at a time.
    const ana = yardSaid();
    const y = yard({ ...ONE, "ATRUCK": { at: [9000, 0], type: typeIn("TRUCK-1") }, "ZTRUCK": { at: [-9000, 0], type: typeIn("TRUCK-1") } }, { ride: false });
    const hear = (id: string, connection: string) => { y.play.hear([{ ...ana, id }], { connection, name: connection }); y.tick(0.4); return Math.sign(y.drawn("load-1").x[0] ?? NaN); };
    expect(hear("ztruck", "zoe")).toBe(-1);
    expect(hear("atruck", "ana")).toBe(1);
    expect(hear("ztruck", "zoe")).toBe(1);
    y.play.left("ana");
    expect(hear("ztruck", "zoe")).toBe(-1);
  });

  it("goes unsaid until there is one, so a truck without loads says what it did before", () => {
    const y = yard({});
    y.tick(0.5, "W");
    expect(y.play.said()?.drive).not.toHaveProperty("loads");
  });
});
