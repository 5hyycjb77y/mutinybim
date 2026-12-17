// SPDX-License-Identifier: Apache-2.0
/** №174, synthetic cartridge only. Authorized rotary inputs are prescribed;
 * no cylinder, key, security performance or field hardware is modeled.
 * A signed carrier has one or two eccentric point followers, each on a
 * separate plane, and a positive stop at each end. Outputs are *pushing*
 * rods: seating the same selector again touches its face only at the endpoint.
 * A returning rod separates from a retained selector; it cannot tow it back.
 * Translation ports are ideal links, not additional collision solids.
 */
import type { LockKit } from "./r25-m029-case";
import { solveGraph } from "./joint-graph";
import { readGraph, type Band, type GraphRequest, type Reading3 } from "./joint-graph-witness";
import { paveNdSha } from "./pave-nd-witness";
import { checkLockControls } from "./r25-m029-controls-witness";

type Grade = "met" | "short" | "not proven";
type Selection = Pick<LockKit, "dog" | "stops" | "insideCam" | "outsideCam" | "thumbturn" | "deadbolt">;
export interface ControlsInput extends Selection {
  /** Force bands on each spring-return output plunger. Quarter-unit lattice.
   * Prescribed manual return of the driver, not a self-returning cylinder. */
  preloadN: Band;
  rateNPerMm: Band;
  rodDragN: Band;
  dogDragN: Band;
  availableNmm: Band;
  buttonN: Band;
}
export function controlsInput(kit: LockKit): ControlsInput {
  const { dog, stops, insideCam, outsideCam, thumbturn, deadbolt } = kit;
  return { dog, stops, insideCam, outsideCam, thumbturn, deadbolt,
    preloadN:[1,2], rateNPerMm:[.25,.5], rodDragN:[.25,.5], dogDragN:[1,2],
    availableNmm:[800,900], buttonN:[8,10] };
}
const actions = ["stopsLock","stopsUnlock","outsideLocks","outsideUnlocks","outsideRetracts",
  "outsideThrowsBolt","outsideWithdrawsBolt","insideLocks","insideUnlocks","thumbLocks",
  "thumbUnlocks","thumbThrowsBolt","thumbWithdrawsBolt","boltLocks","boltUnlocks"] as const;
type Action = typeof actions[number];
type Capabilities = Record<Action | "dogBlocks" | "dogReleases",Grade>;
interface Port {
  action: Action;
  source: "stops" | "outsideCam" | "insideCam" | "thumbturn" | "deadbolt";
  sense: 1 | -1;
  receiver: "dog" | "deadbolt" | "yoke";
  travelMm: number;
  gapMm: number;
}
function hardware(k: ControlsInput) {
  const out: Port[] = [];
  const pair = (source: Port["source"], plus: Action, minus: Action, receiver: Port["receiver"],
    travelMm: number, minusGap = 0) => {
    out.push({ source, action:plus, sense:1, receiver, travelMm, gapMm:0 },
      { source, action:minus, sense:-1, receiver, travelMm, gapMm:minusGap });
  };
  if (k.stops) pair("stops","stopsLock","stopsUnlock","dog",4);
  const c = k.outsideCam;
  if (c === "switch" || c === "lockOnly") {
    pair("outsideCam","outsideLocks","outsideUnlocks","dog",4,c === "lockOnly" ? 5 : 0);
  }
  if (c === "release") out.push({ source:"outsideCam",action:"outsideUnlocks",sense:-1,
    receiver:"dog",travelMm:4,gapMm:0 });
  if (c === "bolt" || c === "combined") pair("outsideCam","outsideThrowsBolt","outsideWithdrawsBolt","deadbolt",12);
  if (c === "latch" || c === "combined") out.push({ source:"outsideCam",action:"outsideRetracts",
    sense:-1,receiver:"yoke", travelMm:12,gapMm:0 });
  if (k.insideCam === "switch") pair("insideCam","insideLocks","insideUnlocks","dog",4);
  if (k.thumbturn === "switch") pair("thumbturn","thumbLocks","thumbUnlocks","dog",4);
  if (k.thumbturn === "bolt") pair("thumbturn","thumbThrowsBolt","thumbWithdrawsBolt","deadbolt",12);
  // A 3:1 rocker on the full-stroke bolt *input plunger*, not the bolt
  // itself: even a repeated command at the bolt stop sweeps the dog.
  // At full throw the bolt holds the selector; buttons then disengage.
  if (k.deadbolt && k.dog === "switch") pair("deadbolt","boltLocks","boltUnlocks","dog",12);
  return out;
}

/** Native G5 audit of the transverse face extent over the entire turn.
 * All tracks use the same normalized angle domain; the requirements
 * separate by port. The signed lift/stop theorem is checked with exact
 * endpoint identities below, not an inequality rounded at sin(90°). */
export function controlsTravelRequest(k: ControlsInput): GraphRequest {
  const require: Reading3[] = [];
  for (const p of hardware(k)) {
    if (p.source === "stops" || p.source === "deadbolt") continue;
    const value = { op:"point", frame:0, point:[p.travelMm/1000,0,0],axis:0 } as const;
    require.push({id:p.action+".near",value,relation:">",limit:-.001},
      {id:p.action+".far",value,relation:"<=",limit:(p.travelMm+1)/1000});
  }
  return { motion:{kind:"box"},graph:{drivers:[{id:"profileAngleDeg",range:[-90,90]}],
    joints:[{id:"carrier",kind:"R",parent:-1,at:[0,0,0],axis:2,q:[{d:0}]}],
    seed:[],constraints:[],rows:[],bodies:[],pairs:[],excludeAdjacent:false,
    hooks:{inflate:[],require},maxDepth:0,maxLeaves:1} };
}

/** t=tan(|angle|/2) ∈ [0,1]. Projecting each pin onto its follower
 * normal gives r·2t/(1+t²), monotone since 1−t²≥0. At t=0,1 this
 * is exactly 0,r. Transverse coordinate r(1−t²)/(1+t²) stays on
 * [-1,r+1]. No sampling. All force products below are bounded dyadics.
 * Ideal rolling contact and rigid stops. A direct button works through
 * the same spring plunger; the bolt drive has a positive 3:1 shuttle. */
function derive(input: ControlsInput) {
  const capabilities = Object.fromEntries(actions.map(a => [a,"short"])) as Capabilities;
  // Local collar point (8 cos φ, 8 sin φ): at the locked endpoint x=8
  // is strictly inside [6,10] at y=0 with dy/dφ=8>0. The free dog starts
  // at x=10, beyond every x along the collar sweep. No torque claim.
  const present = input.dog !== "none", canSlide = input.dog === "switch";
  const dog = { collarMm:8, lockedNearMm:present ? 6 : null, widthMm:present ? 4 : 0,
    openNearMm:present ? 6 + (canSlide ? 4 : 0) : null, pointSpeedMmPerRad:8 };
  capabilities.dogBlocks = dog.lockedNearMm !== null && dog.lockedNearMm < dog.collarMm &&
    dog.collarMm < dog.lockedNearMm+dog.widthMm && dog.pointSpeedMmPerRad > 0 ? "met" : "short";
  capabilities.dogReleases = dog.openNearMm === null || dog.openNearMm > dog.collarMm ? "met" : "short";
  const ports = hardware(input);
  const contact = ports.map(p => {
    const reduction = p.source === "deadbolt" ? 3 : 1;
    const target = p.receiver === "dog" ? canSlide : p.receiver === "deadbolt" ? input.deadbolt : true;
    const demand = p.receiver === "dog" ? 4 : 12;
    const rise = Math.max(0,p.travelMm-p.gapMm);
    const resistance = p.receiver === "dog" ? input.dogDragN[1] : p.receiver === "deadbolt" ? 16 : 24;
    const direct = p.source === "deadbolt";
    const force = direct ? 0 : input.preloadN[1] + rise*input.rateNPerMm[1] + input.rodDragN[1];
    const effort = direct ? resistance : (force + (target && rise>0 ? resistance : 0)) *
      (p.source === "stops" ? 1 : p.travelMm);
    // t=1/2: denominator 5, signed centre and driven travel in fifths
    // of a mm. Non-rotary ports are measured at 4/5 input stroke.
    const atFourFifths = {
      pinX5:direct || p.source === "stops" ? null : 3*p.travelMm,
      signedInput5:p.sense*4*p.travelMm,
      delivered5:target ? Math.max(0,4*p.travelMm-5*p.gapMm)/reduction : 0,
    };
    return { ...p, reduction, target, demandMm:demand, riseMm:rise, atFourFifths,
      drivenMm:target ? rise/reduction : 0, endGapMm:Math.max(0,p.gapMm-p.travelMm),
      returnReserveN:direct ? null : input.preloadN[0]-input.rodDragN[1],
      effort, unit:direct ? "N@dog" : p.source === "stops" ? "N" : "Nmm" };
  });
  const traces = contact.map(c => {
    const total = contact.filter(t => t.source===c.source && t.sense===c.sense)
      .reduce((s,t) => s+t.effort,0);
    const limit = c.source === "stops" ? input.buttonN[0] :
      c.source === "deadbolt" ? 3 : input.availableNmm[0];
    const stop = !c.target ? "no-moving-target" : c.drivenMm < c.demandMm ? "insufficient-throw" :
      c.returnReserveN!==null && c.returnReserveN<=0 ? "rod-return-unproved" :
      total>limit ? "drive-budget-unproved" : null;
    const status: Grade = !stop ? "met" : !c.target || c.drivenMm<c.demandMm ? "short" : "not proven";
    capabilities[c.action]=status;
    return { ...c, total, limit, stop, status };
  });
  const first = traces.find(t=>t.status==="short") ?? traces.find(t=>t.status==="not proven");
  return { capabilities, status:first?.status ?? "met", stop:first ? first.action+":"+first.stop : null,
    witness:{dog,traces} };
}
export type LockControlsReceipt = ReturnType<typeof proveLockControls>;
export function proveLockControls(input: ControlsInput) {
  const fixture: ControlsInput = JSON.parse(JSON.stringify(input));
  const request = controlsTravelRequest(fixture);
  const result = readGraph(solveGraph(request),request);
  if (result.status!=="ok" || result.summary.verdict!=="clear") throw Error("follower face not established");
  const {witness,...fields} = derive(fixture);
  const declared = {schema:"mutiny.spatial/2" as const,kind:"m029-controls" as const,input:fixture,...fields};
  const receipt = {...declared,witness,declaredDigest:paveNdSha(declared),storedDigest:paveNdSha(witness)};
  if (!checkLockControls(receipt,input)) throw Error("unsupported profile or invalid force bands");
  return receipt;
}
