/** @jest-environment node */
// Moves proofs to IFC and back (roadmap step 10). bim-cli is the one package that sees both bim-ifc
// (the set) and bim-lint (the proof and its independent checker), so the round trip is tested here.
import { exportIfc, readMoveProofs, type MoveProofRecord } from "@permitzip/bim-ifc";
import { checkSweptPath, moveProofRecord, recheckImportedProof, VEHICLE_MODEL, type PathSegment } from "@permitzip/bim-moves";
import { stepString } from "../../bim-ifc/src/step";
import { certifyChain } from "../../bim-moves/src/geometry/chain";
import { fourBar } from "../../bim-moves/src/geometry/chain-templates";
import { chainTravel, composeAnswer, witnessDigest, type MoveAnswer, type MoveWitness, type Travel } from "../../bim-moves/src/geometry/moves-answer";
import { twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";
import { runMutiny, type MutinyIo } from "../src/cli";
import { modelFileText } from "../src/model-file";

const DRAWN = { id: "parts-drawn-at-from", statement: "Each mapped part is drawn at the chain's pose at the start of the range." };

/** A four-bar that turns through: Clear over 0→90°, with a declared assumption. */
function clearChain(): MoveAnswer {
  const t = fourBar({ ground: 4, crank: 1, coupler: 4, rocker: 3 }), run = { from: 0, to: 90 };
  return composeAnswer({ travel: chainTravel(t.chain, run, certifyChain(t.chain, { ...run, start: t.start })), declared: [DRAWN], needs: [DRAWN.id] });
}
/** A four-bar that binds before 180°: Not proven, halted. */
function haltedChain(): MoveAnswer {
  const t = fourBar({ ground: 4, crank: 2, coupler: 3, rocker: 2.5 }), run = { from: 0, to: 180 };
  return composeAnswer({ travel: chainTravel(t.chain, run, certifyChain(t.chain, { ...run, start: t.start })) });
}
/** The ROLL T2 truck: a 9 m left turn whose front corner sweeps through a post. Blocked (built as move-vehicle.ts builds it). */
function blockedTruck(): MoveAnswer {
  const vehicle = { wheelbase: 5800, track: 2500, maxSteerDeg: 45, layers: [{ id: "body", x: [-2400, 7500] as const, y: [-1300, 1300] as const, z: [300, 2200] as const }] };
  const start = { x: 0, y: 0, headingDeg: 0 }, segments: PathSegment[] = [{ kind: "arc", radius: 9000, side: "left", deg: 90 }];
  const obstacles = [{ id: "post", kind: "post" as const, at: [12000, 9000] as const, radius: 0, z: [0, 1000] as const, clearance: 0 }];
  const path = checkSweptPath({ vehicle, start, segments, obstacles });
  const travel: Travel = {
    kind: "path", params: { vehicle, start, segments, obstacles }, driver: { joint: "route", unit: "len", from: 0, to: path.length },
    certified: !path.halt, certifiedTo: path.validTo, segments: path.segments.map((s) => ({ index: s.index, from: s.from, to: s.to, pairs: s.pairs })),
  };
  const c = path.firstContact!;
  return composeAnswer({ travel, declared: [VEHICLE_MODEL], needs: [VEHICLE_MODEL.id], contact: { grade: c.grade, withId: c.obstacle, at: c.at } });
}

function model() {
  const m = twoLevels("moves-ifc");
  // Three walls stand in for the three moving elements: the set is the same on any product.
  m.ok({ type: "create_elements", idPrefix: "mover", kind: "wall", levelId: "L1",
    size: { thicknessMm: 200, heightMm: 3000 }, points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }] });
  return m.head;
}
const answers = { "mover-1": clearChain(), "mover-2": blockedTruck(), "mover-3": haltedChain() };
function exported() {
  const moveProofs: MoveProofRecord[] = Object.entries(answers).map(([id, a]) => moveProofRecord(id, a));
  return exportIfc({ model: model(), project: { id: "moves-ifc", name: "Synthetic movers" }, timeStamp: "2026-12-13T00:00:00", moveProofs });
}
/** Import a file and re-check the proof on one element. */
function importOne(text: string, globalId: string) {
  const p = readMoveProofs(text).find((x) => x.element.globalId === globalId);
  if (!p) throw new Error(`no proof on ${globalId}`);
  return { imported: p, rechecked: recheckImportedProof(p) };
}
/** Swap the Witness text of one element for another witness, written as the exporter writes text. */
function swapWitness(text: string, from: MoveWitness, to: MoveWitness): string {
  const was = stepString(JSON.stringify(from)), now = stepString(JSON.stringify(to));
  if (!text.includes(was)) throw new Error("witness text not found");
  return text.replace(was, now).replace(stepString(from.digest), stepString(to.digest));
}

describe("Moves proofs round-trip through IFC", () => {
  const out = exported();
  const gid = (id: keyof typeof answers) => out.report.globalIds[id]!;

  it("the fixtures are what they say: Clear chain, Blocked truck, Not proven chain", () => {
    expect([answers["mover-1"].verdict, answers["mover-2"].verdict, answers["mover-3"].verdict]).toEqual(["clear", "blocked", "not_proven"]);
  });

  it("every imported proof reads Not proven until it is re-checked, whatever the file reports", () => {
    const proofs = readMoveProofs(out.text);
    expect(proofs.map((p) => p.reported.verdict)).toEqual(["Clear", "Blocked", "NotProven"]);
    expect(proofs.map((p) => p.verdict)).toEqual(["not_proven", "not_proven", "not_proven"]);
    expect(proofs.every((p) => p.reason === "imported-not-rechecked")).toBe(true);
  });

  it("re-checking an honest Clear chain restores Clear, and says what it did not re-check", () => {
    const { rechecked } = importOne(out.text, gid("mover-1"));
    expect(rechecked).toMatchObject({ status: "rechecked", verdict: "clear", certifiedTo: 90, covers: ["travel"] });
    if (rechecked.status !== "rechecked") return;
    expect(rechecked.carried.some((c) => c.startsWith("obstacle clearance"))).toBe(true);
    expect(rechecked.witness.digest).toBe(answers["mover-1"].witness.digest);
  });

  it("re-checking an honest Blocked truck restores Blocked: the path witness holds the contact itself", () => {
    const { imported, rechecked } = importOne(out.text, gid("mover-2"));
    expect(imported.reported.driver).toMatchObject({ joint: "route", kind: "route", unit: "len" });
    expect(rechecked).toMatchObject({ status: "rechecked", verdict: "blocked" });
    if (rechecked.status === "rechecked") expect(rechecked.covers).toContain("every obstacle pair and contact in the witness");
  });

  it("re-checking an honest Not proven keeps it Not proven (never upgraded)", () => {
    const { rechecked } = importOne(out.text, gid("mover-3"));
    expect(rechecked).toMatchObject({ status: "rechecked", verdict: "not_proven" });
  });

  describe("a hand-edited file is refused, and the proof stays Not proven", () => {
    const blocked = answers["mover-2"].witness, clear = answers["mover-1"].witness;
    const refusal = (text: string, id: keyof typeof answers) => {
      const r = importOne(text, gid(id)).rechecked;
      expect(r.verdict).toBe("not_proven");
      return r.status === "refused" ? r.refusal : r.status;
    };

    it("Blocked rewritten as Clear: the witness still holds the contact", () => {
      // Only mover-2 reports Blocked, so the one label is its Verdict.
      const edited = out.text.replace("IFCLABEL('Blocked')", "IFCLABEL('Clear')");
      expect(edited).not.toBe(out.text);
      expect(refusal(edited, "mover-2")).toBe("verdict-unsupported");
    });

    it("Not proven rewritten as Clear: the witness's travel halted", () => {
      expect(refusal(out.text.replace("IFCLABEL('NotProven')", "IFCLABEL('Clear')"), "mover-3")).toBe("verdict-unsupported");
    });

    it("one number in the witness changed: its own digest no longer matches", () => {
      const tampered = { ...clear, certifiedTo: 89 } as MoveWitness;
      const edited = out.text.replace(stepString(JSON.stringify(clear)), stepString(JSON.stringify(tampered)));
      expect(refusal(edited, "mover-1")).toBe("witness-rejected");
    });

    it("the set's WitnessDigest changed: it no longer names the witness", () => {
      const other = "sha256:" + "0".repeat(64);
      const edited = out.text.replace(`IFCLABEL(${stepString(clear.digest)})`, `IFCLABEL(${stepString(other)})`);
      expect(edited).not.toBe(out.text);
      expect(refusal(edited, "mover-1")).toBe("digest-mismatch");
    });

    it("a re-sealed forgery (contact deleted, digest recomputed, verdict Clear) fails the independent checker", () => {
      const { digest: _d, ...body } = blocked;
      const segments = (body.segments as { pairs: { lower: number; upper: number; contactAt: number | null }[] }[])
        .map((s) => ({ ...s, pairs: s.pairs.map((q) => ({ ...q, contactAt: null, lower: 50, upper: Math.max(q.upper, 50) })) }));
      const forged = { ...body, segments } as Omit<MoveWitness, "digest">;
      const sealed = { ...forged, digest: witnessDigest(forged) } as MoveWitness;
      const edited = swapWitness(out.text, blocked, sealed).replace("IFCLABEL('Blocked')", "IFCLABEL('Clear')");
      expect(refusal(edited, "mover-2")).toBe("witness-rejected");
    });

    it("a summary that disagrees with the witness (DriverTo) is refused", () => {
      const edited = out.text.replace(/IFCPROPERTYSINGLEVALUE\('DriverTo',\$,IFCREAL\(90\.\)/, "IFCPROPERTYSINGLEVALUE('DriverTo',$,IFCREAL(95.)");
      expect(edited).not.toBe(out.text);
      expect(refusal(edited, "mover-1")).toBe("summary-mismatch");
    });

    it("a witness that is not JSON is refused", () => {
      const w = stepString(JSON.stringify(clear));
      expect(refusal(out.text.replace(w, `${w.slice(0, -1)}}}}'`), "mover-1")).toBe("witness-unreadable");
    });
  });
});

describe("mutiny export ifc --moves", () => {
  function memoryIo(files: Map<string, Uint8Array>, sink: string[]): MutinyIo {
    return {
      repoRoot: ".", now: () => "2026-12-13T00:00:00Z",
      readFile: async (f) => files.get(f)!, readFileIfExists: async (f) => files.get(f) ?? null,
      writeFile: async (f, b) => void files.set(f, b), stdout: (t) => sink.push(t), stderr: (t) => sink.push(t),
    };
  }
  const enc = (t: string) => new TextEncoder().encode(t);
  const proofsJson = (rows: unknown) => enc(JSON.stringify(rows));

  it("writes each proof from a checks.move answer (JSON, with Infinity as null) on its element", async () => {
    const files = new Map([["m.model.json", enc(modelFileText(model()))], ["p.json", proofsJson([{ elementId: "mover-1", proof: answers["mover-1"] }, { elementId: "mover-2", proof: answers["mover-2"] }])]]);
    const sink: string[] = [];
    expect(await runMutiny(["export", "ifc", "m.model.json", "--out", "m.ifc", "--moves", "p.json"], memoryIo(files, sink))).toBe(0);
    const proofs = readMoveProofs(new TextDecoder().decode(files.get("m.ifc")!));
    expect(proofs.map((p) => recheckImportedProof(p).verdict)).toEqual(["clear", "blocked"]);
  });

  it("refuses a proof whose witness does not re-check, and writes nothing", async () => {
    const forged = { ...answers["mover-1"], witness: { ...answers["mover-1"].witness, certifiedTo: 120 } };
    const files = new Map([["m.model.json", enc(modelFileText(model()))], ["p.json", proofsJson([{ elementId: "mover-1", proof: forged }])]]);
    const sink: string[] = [];
    expect(await runMutiny(["export", "ifc", "m.model.json", "--out", "m.ifc", "--moves", "p.json"], memoryIo(files, sink))).not.toBe(0);
    expect(files.has("m.ifc")).toBe(false);
    expect(sink.join("\n")).toContain("does not re-check");
  });
});
