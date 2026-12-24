/** @jest-environment node */
// Showcase sheet G-455: a door whose lock, bolt and closer work. Each number here is worked by hand from the sizes, not read back from the part.
import { MeshCache } from "@permitzip/bim-geometry";
import { elementsOfKind, partBodyMeshes, partBodyPoses, PartPlay, partTypeIssues, setPartMeshProvider, type ParamValue, type PartTypeDefinition } from "@permitzip/bim-kernel";
import manifoldModule, { type ManifoldToplevel } from "manifold-3d";
import { nodeManifoldEngine } from "../../bim-geometry/testing/node-manifold";
import { HARDWARE_LIST, SHOWCASE_DOOR_HARDWARE } from "../src/seed/showcase-door-hardware";
import { bigLock, BIG_LOCK, doorAnswers, DOOR_MM, workedValue, workingDoor } from "../src/seed/showcase-door-hardware-parts";
import { withShowcaseFixture } from "../testing/showcase";

type Values = Readonly<Record<string, ParamValue>>;
const door = workingDoor(), big = bigLock();
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
const sin = (deg: number) => Math.sin((deg * Math.PI) / 180);
const at = (def: PartTypeDefinition, values: Values) => {
  const read = (name: string) => workedValue(def, values, name);
  return { latchOut: 10 - read("latch_back"), boltOut: 25 - read("bolt_back"), leaf: def === door ? read("leaf_turn") : 0 };
};
/** A lever turned until its hub's 15 mm arm has gone this far sideways, as a share of its full turn. */
const FULL_TURN = (Math.asin(12 / 15) * 180) / Math.PI;
const turnedTo = (mm: number) => (Math.asin(mm / 15) * 180) / Math.PI / FULL_TURN;
/** The gap between the leaf's edge and the frame: what is out no farther than this holds nothing. */
const GAP = 3;

let manifold: ManifoldToplevel;
beforeAll(async () => {
  setPartMeshProvider(new MeshCache(await nodeManifoldEngine()));
  manifold = await manifoldModule();
  manifold.setup();
});
afterAll(() => setPartMeshProvider(null));

/** Each pair of bodies that share more than `overMm3`, by the solids themselves. */
function through(def: PartTypeDefinition, values: Values, overMm3: number): string[] {
  const solids = partBodyMeshes(def, values).map(({ id, mesh }) => {
    const raw = new manifold.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: mesh.indices });
    raw.merge();
    return { id, solid: new manifold.Manifold(raw) };
  });
  const found = solids.flatMap((a, i) => solids.slice(i + 1).flatMap((b) => {
    const shared = a.solid.intersect(b.solid), volume = shared.volume();
    shared.delete();
    return volume > overMm3 ? [`${a.id} and ${b.id} share ${volume.toFixed(1)} mm³ at ${JSON.stringify(values)}`] : [];
  }));
  for (const { solid } of solids) solid.delete();
  return found;
}

/** The door used as a person would, a thirtieth of a second at a time: what its bodies do on the way. */
function played(values: Values, uses: readonly { readonly use: string; readonly seconds: number }[]): Values[] {
  const play = new PartPlay((id) => (id === "door" ? { definition: door, values } : null), () => ["door"]);
  const seen: Values[] = [];
  for (const { use, seconds } of uses) {
    play.use("door", use);
    for (let t = 0; t < seconds; t += 1 / 30) {
      play.step(1 / 30);
      seen.push({ ...play.valuesOf("door") });
    }
  }
  return seen;
}

it("has no part-type issues", () => {
  expect(partTypeIssues(door)).toEqual([]);
  expect(partTypeIssues(big)).toEqual([]);
});

it("leaves the latch alone for the lever's first 2 mm, and draws all 10 at the end", () => {
  for (const def of [door, big]) for (const lever of ["inside", "outside"]) {
    const back = (mm: number) => 10 - at(def, { bolt: 0, [lever]: turnedTo(mm) }).latchOut;
    expect(back(1)).toBeCloseTo(0, 6);
    expect(back(2)).toBeCloseTo(0, 6);
    expect(back(7)).toBeCloseTo(5, 6);
    expect(10 - at(def, { bolt: 0, [lever]: 1 }).latchOut).toBeCloseTo(10, 6);
  }
});

it("keeps the leaf shut whenever the bolt reaches the strike, whatever else is moved", () => {
  let held = 0;
  for (const bolt of steps(40)) for (const lever of [0, 0.5, 1]) for (const pushed of steps(10)) for (const pulled of [0, 0.5, 1]) {
    const { boltOut, leaf } = at(door, { bolt, inside: 0, outside: lever, pushed, pulled });
    if (boltOut > GAP + 1e-9) { held++; expect({ bolt, lever, pushed, pulled, leaf }).toMatchObject({ leaf: 0 }); }
  }
  expect(held).toBeGreaterThan(1000);
});

it("draws the latch and a thrown bolt together with one turn of the inside lever, and only the latch with the outside one", () => {
  expect(at(door, { bolt: 1, inside: 1 })).toMatchObject({ latchOut: expect.closeTo(0, 6), boltOut: expect.closeTo(0, 6) });
  expect(at(door, { bolt: 1, outside: 1 })).toMatchObject({ latchOut: expect.closeTo(0, 6), boltOut: expect.closeTo(25, 6), leaf: 0 });
  const answers = Object.fromEntries(doorAnswers(door).map((a) => [`${a.control}, ${a.bolted ? "bolted" : "latched"}`, a.leafDeg > 0]));
  expect(answers).toEqual({ "Inside lever, latched": true, "Inside lever, bolted": true, "Outside lever, latched": true, "Outside lever, bolted": false });
});

it.each([["inside_lever", 0], ["inside_lever", 1], ["outside_lever", 0]])("%s with the bolt at %s: latch and bolt are clear of the strike before the leaf leaves it, then it shuts and latches", (use, bolt) => {
  const seen = played({ bolt }, [{ use, seconds: 9 }]).map((values) => at(door, values));
  const first = seen.findIndex(({ leaf }) => leaf > 0);
  expect(first).toBeGreaterThan(0);
  // Its edge has gone less than a millimetre when both are inside the gap.
  for (const { latchOut, boltOut } of seen.slice(first).filter(({ leaf }) => 925 * sin(leaf) > 0.8 && 925 * sin(leaf) < 30)) {
    expect(latchOut).toBeLessThanOrEqual(GAP);
    expect(boltOut).toBeLessThanOrEqual(GAP);
  }
  expect(Math.max(...seen.map(({ leaf }) => leaf))).toBeCloseTo(90, 6);
  expect(seen.at(-1)).toMatchObject({ leaf: 0, latchOut: expect.closeTo(10, 6) });
});

it("stays shut when somebody outside tries a bolted door, and opens for whoever is inside", () => {
  const seen = played({ bolt: 1 }, [{ use: "outside_lever", seconds: 8 }]).map((values) => at(door, values));
  expect(Math.max(...seen.map(({ leaf }) => leaf))).toBe(0);
  expect(Math.min(...seen.map(({ latchOut }) => latchOut))).toBeCloseTo(0, 6);
  // Somebody outside is still trying it when somebody inside comes out.
  const both = played({ bolt: 1 }, [{ use: "outside_lever", seconds: 0.5 }, { use: "inside_lever", seconds: 3 }]).map((values) => at(door, values));
  expect(Math.max(...both.map(({ leaf }) => leaf))).toBeCloseTo(90, 6);
});

it("throws the bolt with the key and with the thumbturn, and shuts an open door before it comes out", () => {
  for (const use of ["key", "thumbturn"]) {
    expect(at(door, played({ bolt: 0 }, [{ use, seconds: 2 }]).at(-1)!).boltOut).toBeCloseTo(25, 6);
    const shut = played({ bolt: 0 }, [{ use: "inside_lever", seconds: 2.5 }, { use, seconds: 2 }]).slice(75).map((values) => at(door, values));
    expect(shut[0]?.leaf).toBeGreaterThan(80);
    for (const { leaf, boltOut } of shut) if (leaf > 0) expect(boltOut).toBeLessThan(1e-6);
    expect(shut.at(-1)).toMatchObject({ leaf: 0, boltOut: expect.closeTo(25, 6) });
  }
});

it("keeps both closer arms on their pins through the swing", () => {
  const { pin, closer: { spindle, shoe, mainArm, forearm } } = DOOR_MM;
  let open = 0;
  for (const pushed of steps(60)) {
    const leaf = at(door, { pushed }).leaf, a = (-leaf * Math.PI) / 180;
    // Where the spindle is by the leaf's own turn, and the elbow by the two arms' lengths, on the room's side.
    const [rx, ry] = [spindle.x - pin.x, spindle.y - pin.y];
    const s = { x: pin.x + rx * Math.cos(a) - ry * Math.sin(a), y: pin.y + rx * Math.sin(a) + ry * Math.cos(a) };
    const [dx, dy] = [shoe.x - s.x, shoe.y - s.y], apart = Math.hypot(dx, dy);
    const along = (mainArm ** 2 - forearm ** 2 + apart ** 2) / (2 * apart), off = Math.sqrt(mainArm ** 2 - along ** 2);
    const elbows = [1, -1].map((side) => ({ x: s.x + (along * dx - side * off * dy) / apart, y: s.y + (along * dy + side * off * dx) / apart }));
    const poses = new Map(partBodyPoses(door, { pushed }).map((body) => [body.id, body.transform]));
    const put = (body: string, x: number, y: number) => {
      const m = poses.get(body);
      if (!m) throw new Error(`no ${body}`);
      return { x: m[0] * x + m[4] * y + m[12], y: m[1] * x + m[5] * y + m[13] };
    };
    const apartFrom = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
    const drawn = spindle.x + mainArm;
    expect(apartFrom(put("arm", spindle.x, spindle.y), s)).toBeLessThan(0.01);
    const elbow = put("arm", drawn, spindle.y);
    expect(Math.min(...elbows.map((e) => apartFrom(e, elbow)))).toBeLessThan(0.01);
    expect(apartFrom(put("forearm", drawn, spindle.y), elbow)).toBeLessThan(0.01);
    expect(apartFrom(put("forearm", drawn + forearm, spindle.y), shoe)).toBeLessThan(0.01);
    open = Math.max(open, leaf);
  }
  expect(open).toBeCloseTo(90, 6);
});

it("passes nothing through anything else on the door", () => {
  const poses: Values[] = [
    ...steps(8).map((pushed) => ({ pushed })), ...steps(12).map((i) => ({ pushed: 0.05 + 0.08 * i })), ...steps(6).map((bolt) => ({ bolt })),
    ...steps(6).map((inside) => ({ bolt: 1, inside })), ...steps(4).map((outside) => ({ bolt: 1, outside })), ...steps(4).map((key) => ({ key })),
    ...played({ bolt: 1 }, [{ use: "inside_lever", seconds: 8 }]).filter((_, i) => i % 6 === 0),
  ];
  expect(poses.flatMap((values) => through(door, values, 0.5))).toEqual([]);
}, 60_000);

it("passes nothing through anything else in the lock on the stand", () => {
  const poses: Values[] = [
    ...steps(12).map((bolt) => ({ bolt })), ...[0, 0.5, 1].flatMap((bolt) => steps(12).map((inside) => ({ bolt, inside }))), ...steps(6).map((outside) => ({ bolt: 1, outside })), ...steps(6).map((outside) => ({ bolt: 0, inside: 1, outside })),
  ];
  // Four times the size is 64 times the volume.
  expect(poses.flatMap((values) => through(big, values, 32))).toEqual([]);
}, 60_000);

it("moves the lock on the stand as the door's moves, four times as far", () => {
  const where = (def: PartTypeDefinition, values: Values, body: string) => partBodyPoses(def, values).find(({ id }) => id === body)!.transform;
  const cases: readonly Values[] = [{ bolt: 1, inside: 0.6 }, { bolt: 0.4 }, { bolt: 1, outside: 1 }, { bolt: 0, inside: 1 }];
  for (const values of cases) for (const body of ["latch", "bolt"]) {
    expect(where(big, values, body)[12]).toBeCloseTo(BIG_LOCK.scale * where(door, values, body)[12], 6);
  }
  expect(where(big, { bolt: 0, inside: 1 }, "latch")[12]).toBeCloseTo(-40, 6);
});

describe("on its sheet", () => {
  const showcase = withShowcaseFixture();
  it("lists only what is on the door, and names every body that moves", () => {
    const moving = (door.model as unknown as { readonly joints: readonly { readonly kind: string; readonly child: string }[] }).joints.filter(({ kind }) => kind !== "fixed").map(({ child }) => child);
    expect(HARDWARE_LIST.flatMap(({ bodies }) => bodies).sort()).toEqual([...moving].sort());
  });
  it("stands in the Showcase in its own hidden group, unbolted, with the lock on the stand bolted", () => {
    const parts = elementsOfKind(showcase().elements, "part").filter(({ mark }) => mark === "DOOR-1" || mark === "LOCK-1");
    expect(parts.map(({ id }) => id).sort()).toEqual([SHOWCASE_DOOR_HARDWARE.door.partId, SHOWCASE_DOOR_HARDWARE.lock.partId].sort());
    expect(at(door, {})).toMatchObject({ boltOut: 0, latchOut: 10 });
    expect(at(big, {})).toMatchObject({ boltOut: 25, latchOut: 10 });
  });
});
