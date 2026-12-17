/** @jest-environment node */
/* @mutinybim-bare-kernel (public diagnostic only; H1 keeps ordinary setup). */
"use strict";

// H0 diagnostic overlay; never a product or timing input.
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { encode, independentResealPaving, numberBits } = require("./h0-qualification-wire.mjs");

const sha = (b) => createHash("sha256").update(b).digest("hex");
const observed = Object.create(null);
const bits = (xs) => xs.map(numberBits);
const caseState = { captured: 0, fixtureGet: 0, fixtureBuild: 0 };
function sealedClone() {
  caseState.fixtureGet++;
  if (!caseState.captured) {
    caseState.fixtureBuild++;
    caseState.captured = JSON.stringify({ cells: [{ key: [0, 0], axes: [0] }] });
  }
  return JSON.parse(caseState.captured);
}
if (process.env.H0_EAGER_CONTROL === "yes") sealedClone(); // Reduced protocol mutant only.
const collectionBuilds = caseState.fixtureBuild;

describe("H0 public qualification", () => {
  it("native reader arithmetic and IEEE edges", () => {
    expect.assertions(7);
    const d = require("../src/geometry/diaphragm-witness.ts");
    const path = require("../src/geometry/path-witness.ts");
    const product = bits(d.DUAL.mul([2, 3], [4, 5]));
    const negative = bits(d.DUAL.div([1, 1], [-1, 1]));
    const tiny = bits(d.DUAL.iv(0, 0));
    const wide = bits(path.checkerTrig.cos([0, 7]));
    const badDiaphragm = d.checkDiaphragmWitness(null);
    const badPath = path.checkPathWitness({}, { from: 0, to: 0 }, []);
    expect(product).toEqual(["401fffffffffffff", "402e000000000001"]);
    expect(negative).toEqual(["fff0000000000000", "7ff0000000000000"]);
    expect(tiny).toEqual(["8000000000000001", "0000000000000001"]);
    expect(wide).toEqual(["bff0000000000000", "3ff0000000000000"]);
    expect(badDiaphragm).toMatchObject({ ok: false, fault: "schema" });
    expect(badPath).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    expect(bits([-0, 0])).toEqual(["8000000000000000", "0000000000000000"]);
    observed.numeric = encode({ product, negative, tiny, wide, badDiaphragm, badPath, zero: [-0, 0] });
  });

  it("one cell generated and independently read or refused", () => {
    expect.assertions(9);
    const s = require("../src/geometry/pave-chain.ts");
    const c = require("../src/geometry/pave-chain-witness.ts");
    const f = {
      joints: [{ id: "slide", kind: "P", parent: -1, at: [0, 0], dir: [1, 0], range: [0, 1] }],
      grid: [1], maxLevel: 0, pieces: [{ id: "shoe", joint: 0, points: [[0, 0]] }],
      obstacles: [],
    };
    const a = s.paveChain(f);
    const clean = c.checkPaveChainWitness(a.witness, { receiving: f });
    const stale = c.checkPaveChainWitness(a.witness, { receiving: { ...f, grid: [2] } });
    const tamper = c.checkPaveChainWitness({ ...a.witness, digest: "deliberately-wrong" }, { receiving: f });
    const { witness: forged } = independentResealPaving({
      ...a.witness, cells: [{ key: [0, 0], verdict: "blocked", contact: [0, 0, 0, 0, 0, 0] }],
      count: { clear: 0, blocked: 1, undecided: 0 },
    });
    const impossible = c.checkPaveChainWitness(forged, { receiving: f });
    const invalid = s.paveChain({ ...f, grid: [0] });
    const witnessBytes = JSON.stringify(a.witness);
    const peerPath = process.env.H0_PEER_WITNESS;
    const peer = peerPath ? readFileSync(peerPath, "utf8") : witnessBytes;
    const peerResult = c.checkPaveChainWitness(JSON.parse(peer), { receiving: f });
    expect(s.paveChainProblem(f)).toBeNull();
    expect(a.verdict).toBe("clear");
    expect(a.stats.evaluated).toBe(1);
    expect(clean).toMatchObject({ status: "ok", verdict: "clear", cells: 1, count: { clear: 1, blocked: 0, undecided: 0 } });
    expect(stale).toMatchObject({ status: "rejected", reason: "stale" });
    expect(tamper).toMatchObject({ status: "rejected", reason: "digest" });
    expect(impossible).toMatchObject({ status: "rejected", reason: "contact" });
    expect(invalid).toMatchObject({ verdict: "not_proven", stats: { evaluated: 0 } });
    expect(peerResult).toStrictEqual(clean);
    observed.paving = encode({ a, clean, stale, tamper, impossible, invalid, peerResult });
    observed.witnessSha256 = sha(witnessBytes);
    observed.peerSha256 = sha(peer);
    writeFileSync(join(process.env.H0_OBSERVATION_DIR, "witness.json"), witnessBytes, { flag: "wx" });
  });

  it("unrelated module keeps its local Infinity", () => {
    expect.assertions(2);
    const x = require("./h0-qualification-collision.js").readCollision();
    expect(x.local).toBe(41);
    expect(x.globalInfinite).toBe(true); // H0-DROP-ASSERTION
    observed.collision = encode(x);
  });

  it("reduced separate-copy protocol stays lazy and detaches nested edits", () => {
    expect.assertions(5);
    expect(collectionBuilds).toBe(0);
    const a = sealedClone();
    a.cells[0].key[0] = 7;
    a.cells[0].axes.push(9);
    const b = sealedClone();
    expect(b.cells[0].key).toEqual([0, 0]);
    expect(b.cells[0].axes).toEqual([0]);
    expect(a.cells[0]).not.toBe(b.cells[0]);
    expect(caseState.fixtureBuild).toBe(1);
    observed.fixture = encode({ collectionBuilds, builds: caseState.fixtureBuild, gets: caseState.fixtureGet });
  });

  afterAll(() => {
    writeFileSync(join(process.env.H0_OBSERVATION_DIR, "observed.json"), JSON.stringify({
      observed, collectionBuilds, fixtureBuilds: caseState.fixtureBuild, fixtureGets: caseState.fixtureGet, pid: process.pid,
    }), { flag: "wx" });
  });
});
