/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "@jest/globals";
import { paveChainGraph, paveNdGraph, qualifyProjectionVerdict, tierGraph, tierProjection, tierProjectionFor } from "../src/geometry/joint-graph-atlas";
import { checkSpatialLoop, spatialLoopFixture } from "../src/geometry/spatial-loop";
import { loopGraph } from "../src/geometry/joint-graph-fixtures";
import { solveGraph } from "../src/geometry/joint-graph";
import { readGraph } from "../src/geometry/joint-graph-witness";
import { paveChain } from "../src/geometry/pave-chain";
import { gantryFixture, excavatorFixture, wallJibFixture } from "../src/geometry/pave-chain-templates";
import { paveNd } from "../src/geometry/pave-nd";
import { paveNdFixture } from "../src/geometry/pave-nd-templates";
import { paveTier } from "../src/geometry/tier-pave";
import { TIER_MACHINES, tierFixture } from "../src/geometry/tier-pave-templates";

function check(request: ReturnType<typeof tierProjection>["request"]) {
  const witness = solveGraph(request), replay = readGraph(witness, request);
  expect(replay.status).toBe("ok");
  return replay.status === "ok" ? replay.summary.verdict : "not_proven";
}

function noFalseVerdict(oldVerdict: "clear" | "blocked" | "not_proven", nextVerdict: "clear" | "blocked" | "not_proven") {
  expect(nextVerdict).toBe(oldVerdict);
}

describe("joint graph fixture atlas", () => {
  it("preserves each tier fixture's drivers, frame tree, readings, moving bodies and exact slab pairs", () => {
    for (const id of TIER_MACHINES) {
      const source = tierFixture(id), graph = tierGraph(source);
      expect(graph.drivers).toEqual(source.drivers.map(({ id: name, range }) => ({ id: name, range })));
      expect(graph.joints).toHaveLength(source.joints.length + source.obstacles.length);
      expect(graph.joints.slice(0, source.joints.length).map(({ id, parent, at, kind, axis }) => ({ id, parent, at, kind, axis })))
        .toEqual(source.joints.map(({ id: name, parent, at, kind, axis }) => ({ id: name, parent, at, kind, axis })));
      expect(graph.joints.slice(source.joints.length).every(j => j.kind === "fixed" && j.parent === -1 && j.q.length === 0)).toBe(true);
      expect(graph.rows).toHaveLength(source.requirements.length);
      expect(graph.bodies.slice(0, source.bodies.length).map(b => [b.id, b.frame, b.shape]))
        .toEqual(source.bodies.map(b => [b.id, b.frame, { kind: "box", center: b.center, half: b.half }]));
      expect(graph.pairs).toEqual(source.bodies.flatMap((_, body) => source.obstacles.map((__, obstacle) => [source.bodies.length + obstacle, body])));
      expect(graph.maxDepth).toBe(source.maxDepth);
      expect(graph.maxLeaves).toBe(source.maxLeaves);
    }
  });

  it("replays every tier row through the independent graph reader with no false clear or blocked", () => {
    for (const id of TIER_MACHINES) {
      const fixture = tierFixture(id), oldVerdict = paveTier(fixture).verdict;
      const request = tierProjection(fixture).request;
      noFalseVerdict(oldVerdict, check(request));
    }
  });

  it("rebuilds all five named loop cases from graph data and preserves the known answers", () => {
    const cases = [
      ["sarrus", "M333"], ["origami", "M184"], ["rzeppa", "M347"], ["delta", "M249"], ["stewart", "M250"],
    ] as const;
    for (const [kind] of cases) {
      const oldVerdict = checkSpatialLoop(spatialLoopFixture(kind)).verdict;
      const request = { graph: loopGraph(kind), motion: { kind: "box" } as const };
      noFalseVerdict(oldVerdict, check(request));
    }
  });

  it("emits one ordered coordinate expression per joint and preserves squared distance readings", () => {
    const f = tierFixture("M209"), graph = tierGraph(f);
    expect(graph.joints[0]!.q).toHaveLength(1);
    expect(graph.joints[0]!.q[0]).toMatchObject({ op: "+", a: 0 });
    expect(graph.rows.map(r => r.id)).toEqual(f.requirements.map(r => r.id));
    expect(graph.rows.every(r => r.value !== undefined)).toBe(true);
    // The old reader compares squared centre distance with an area threshold.
    expect(graph.rows.every(r => r.value && typeof r.value === "object" && "op" in r.value && r.value.op === "+")).toBe(true);
  });

  it("supports explicitly requested moving-body collision pairs without silently excluding a shared hinge", () => {
    const source = tierFixture("M290"), graph = tierGraph(source, { bodyPairs: [[0, 1]] });
    expect(graph.pairs).toEqual([[2, 0], [2, 1], [0, 1]]);
    expect(graph.excludeAdjacent).toBe(false);
    expect(() => tierGraph(source, { bodyPairs: [[0, 2]] })).toThrow("body-pair-index");
    expect(() => tierGraph(source, { pairs: [[0, 0]] })).toThrow("pair-index");
  });

  it("keeps a direct 3D tier projection exact and clearly labels the motion question", () => {
    const projection = tierProjectionFor("M246");
    expect(projection).toMatchObject({ source: "tier-pave", exactGeometry: true, limitations: [] });
    expect(projection.request.motion).toEqual({ kind: "box" });
    expect(tierProjection(tierFixture("M350")).request.graph.constraints).toEqual([]);
  });

  it("lifts orthogonal planar templates with exact cylinders and through obstacles", () => {
    const nd = paveNdFixture("M128"), ndProjection = paveNdGraph(nd);
    expect(ndProjection.source).toBe("pave-nd");
    expect(ndProjection.exactGeometry).toBe(true);
    expect(ndProjection.request.graph.joints).toHaveLength(nd.joints.length + nd.obstacles.length);
    expect(ndProjection.request.graph.drivers.map(d => d.range)).toEqual(nd.joints.map(j => j.range));
    noFalseVerdict(paveNd(nd).verdict, check(ndProjection.request));

    const curved = paveNdFixture("M360"), curvedProjection = paveNdGraph(curved);
    expect(curvedProjection.exactGeometry).toBe(true);
    expect(curvedProjection.request.graph.bodies.at(-1)!.shape.kind).toBe("cylinder");
    expect(qualifyProjectionVerdict(curvedProjection, "clear").verdict).toBe("clear");
    expect(qualifyProjectionVerdict({ ...curvedProjection, exactGeometry: false }, "blocked")).toEqual({ verdict: "not_proven", reason: "projection-has-conservative-geometry" });

    const chain = paveChainGraph(gantryFixture());
    expect(chain.source).toBe("pave-chain");
    expect(chain.exactGeometry).toBe(true);
    noFalseVerdict(paveChain(gantryFixture()).verdict, check(chain.request));
    expect(paveChainGraph(excavatorFixture()).request.graph.bodies.at(-1)!.shape).toMatchObject({ kind: "cylinder" });
  });

  it("checks each existing ND row fixture the 3D shapes can represent and qualifies curved supersets", () => {
    const representable = ["M087", "M128", "M147", "M186", "M247", "M280", "M281", "M360"] as const;
    for (const id of representable) {
      const fixture = paveNdFixture(id), projection = paveNdGraph(fixture);
      const rawVerdict = check(projection.request);
      const graphVerdict = qualifyProjectionVerdict(projection, rawVerdict).verdict;
      noFalseVerdict(paveNd(fixture).verdict, graphVerdict);
    }

    const jib = wallJibFixture(), projection = paveChainGraph(jib);
    expect(projection.exactGeometry).toBe(true);
    const rawVerdict = check(projection.request);
    noFalseVerdict(paveChain(jib).verdict, qualifyProjectionVerdict(projection, rawVerdict).verdict);
  });

  it("retains scissor kinematics and the source envelope-only arm policy", () => {
    const f = paveNdFixture("M087");
    const bounded = { ...f, obstacles: f.obstacles.map(o => o.id === "post" ? { ...o, w: [0, 1] as const } : o) };
    const projection = paveNdGraph(bounded);
    expect(projection.exactGeometry).toBe(true);
    expect(projection.request.graph.bodies.find(b => b.id === "arm-envelope")?.envelopeOnly).toBe(true);
    const lift = projection.request.graph.joints[2]!.q[0];
    expect(lift).toMatchObject({ op: "/", b: { op: "+", a: 1 } });
  });
});

it("pins an explicit contact inside the question and rejects an escaped pin", () => {
  const { request } = paveChainGraph(gantryFixture());
  const w = solveGraph(request), leaf = w.proof[0]!;
  if ("split" in leaf || !leaf.contact?.pin) throw Error("expected pinned contact");
  expect(w.summary.verdict).toBe("blocked");
  leaf.contact.pin = [42, 0, 0];
  expect(readGraph(w)).toMatchObject({ status: "rejected", reason: expect.stringContaining("pin") });
});
