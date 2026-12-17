// SPDX-License-Identifier: Apache-2.0
/** Standalone reader: fixed cartridge geometry, quarter-unit input bands.
 * Reconstruct the physical channel list first; check contact and force with
 * exact integer scaling, including the two coincident withdrawal loads.
 * Digest is an additional transport check only. */
// SHA-256 from pave-nd-witness.ts, inlined to keep this reader standalone.
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") {
    const e = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(e.map(([k, x]) => [k, sortKeys(x)]));
  }
  return v;
}
const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
function sha256Hex(s: string): string {
  const msg = new TextEncoder().encode(s), n = ((msg.length + 9 + 63) >> 6) << 6, b = new Uint8Array(n);
  b.set(msg); b[msg.length] = 0x80;
  const dv = new DataView(b.buffer), bits = msg.length * 8;
  dv.setUint32(n - 8, Math.floor(bits / 2 ** 32)); dv.setUint32(n - 4, bits >>> 0);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], w = new Uint32Array(64);
  const rot = (x: number, r: number) => (x >>> r) | (x << (32 - r));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + 4 * i);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!, y = w[i - 2]!;
      w[i] = (w[i - 16]! + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7]! + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10))) >>> 0;
    }
    let [a, bb, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K256[i]! + w[i]!) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0; h[1] = (h[1]! + bb) >>> 0; h[2] = (h[2]! + c) >>> 0; h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0; h[5] = (h[5]! + f) >>> 0; h[6] = (h[6]! + g) >>> 0; h[7] = (h[7]! + hh) >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, "0")).join("");
}
/** "sha256:" + hex of the canonical JSON (keys sorted, undefined dropped), as bim-kernel's canonicalJson. */
const hash = (v: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(v)))}`;

type Pair = readonly [number,number];
interface Question {
  dog:string; stops:boolean; outsideCam:string; insideCam:string; thumbturn:string; deadbolt:boolean;
  preloadN:Pair; rateNPerMm:Pair; rodDragN:Pair; dogDragN:Pair; availableNmm:Pair; buttonN:Pair;
}
function valid(q:Question) {
  const bands = [q.preloadN,q.rateNPerMm,q.rodDragN,q.dogDragN,q.availableNmm,q.buttonN];
  return Object.keys(q).length===12 && ["switch","fixed","none"].includes(q.dog) &&
    ["none","switch","release","lockOnly","bolt","combined","latch"].includes(q.outsideCam) &&
    ["none","switch"].includes(q.insideCam) && ["none","switch","bolt"].includes(q.thumbturn) &&
    typeof q.stops==="boolean" && typeof q.deadbolt==="boolean" &&
    bands.every(b => Array.isArray(b) && b.length===2 && b[0]<=b[1] &&
      b.every(v=>typeof v==="number" && Number.isInteger(v*4) && v>=0 && v<=4096)) && q.dogDragN[0]>0;
}
function same(a:unknown,b:unknown):boolean {
  if (a===b) return true;
  if (!a || !b || typeof a!=="object" || typeof b!=="object" || Array.isArray(a)!==Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b) && a.length!==b.length) return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(key => Object.prototype.hasOwnProperty.call(b,key) &&
    same((a as Record<string,unknown>)[key],(b as Record<string,unknown>)[key]));
}

type Track = [string, string, number, string, boolean, number?];
// Separate inventory: action -> [driver, sign, follower, installed, clearance].
// No knowledge of function cards. The combined driver has two withdrawal rods.
function inventory(q:Question): Track[] {
  const k=q.outsideCam, press=q.stops, switchable=k==="switch" || k==="lockOnly";
  const both=k==="combined" || k==="bolt", inside=q.insideCam==="switch";
  const t=q.thumbturn, selector=q.dog==="switch" && q.deadbolt;
  return [
    ["stopsLock","stops",1,"dog",press],["stopsUnlock","stops",-1,"dog",press],
    ["outsideLocks","outsideCam",1,"dog",switchable],
    ["outsideUnlocks","outsideCam",-1,"dog",switchable || k==="release",k==="lockOnly"?5:0],
    ["outsideThrowsBolt","outsideCam",1,"deadbolt",both],
    ["outsideWithdrawsBolt","outsideCam",-1,"deadbolt",both],
    ["outsideRetracts","outsideCam",-1,"yoke",k==="latch" || k==="combined"],
    ["insideLocks","insideCam",1,"dog",inside],["insideUnlocks","insideCam",-1,"dog",inside],
    ["thumbLocks","thumbturn",1,"dog",t==="switch"],["thumbUnlocks","thumbturn",-1,"dog",t==="switch"],
    ["thumbThrowsBolt","thumbturn",1,"deadbolt",t==="bolt"],
    ["thumbWithdrawsBolt","thumbturn",-1,"deadbolt",t==="bolt"],
    ["boltLocks","deadbolt",1,"dog",selector],["boltUnlocks","deadbolt",-1,"dog",selector],
  ];
}
function reconstruct(q:Question) {
  // Collar stop: x=8cosφ, y=8sinφ, speed dy/dφ=8 at rest.
  // For φ in (0,60°] near zero, x in (6,10), y in (0,4).
  // With the slider displaced to x=10 the entire x range lies below it.
  const fixed=q.dog==="fixed", absent=q.dog==="none";
  const dog={collarMm:8, lockedNearMm:absent?null:6,widthMm:absent?0:4,
    openNearMm:absent?null:fixed?6:10,pointSpeedMmPerRad:8};
  const capabilities:Record<string,string>={dogBlocks:absent?"short":"met",dogReleases:fixed?"short":"met"};
  const kit=inventory(q);
  const traces=[];
  const quarterReturn=4*q.preloadN[0]-4*q.rodDragN[1];
  const quarterRod=(mm:number)=>4*q.preloadN[1]+4*q.rateNPerMm[1]*mm+4*q.rodDragN[1];
  for (const [action,source,sense,receiver,installed,gapMm=0] of kit) {
    if (!installed) { capabilities[action]="short"; continue; }
    const rocker=source==="deadbolt", button=source==="stops", isDog=receiver==="dog";
    const reduction=rocker?3:1, demandMm=isDog?4:12;
    const travelMm=reduction*demandMm;
    // Circular support y obeys 0<=|y|<=r, increasing continuously to
    // r on the commanded quadrant. x²=r²−y², x>=0 so the finite face
    // [-1,r+1] is never lost. A wrong cam has 5mm dead space on a 4mm lift.
    const miss=gapMm>=travelMm, riseMm=miss?0:travelMm-gapMm;
    const target=isDog?q.dog==="switch":receiver==="yoke" || q.deadbolt;
    const drivenMm=target?riseMm/reduction:0;
    const receiverLoad=isDog?q.dogDragN[1]*4:receiver==="yoke"?96:64;
    const drive=quarterRod(riseMm)+(miss || !target ? 0 : receiverLoad);
    const effort4=rocker?receiverLoad:button?drive:drive*travelMm;
    const combined=q.outsideCam==="combined" && source==="outsideCam" && sense===-1;
    const total4=combined ? 12*(2*quarterRod(12)+96+(q.deadbolt?64:0)) : effort4;
    const limit=rocker?3:button?q.buttonN[0]:q.availableNmm[0];
    const stop=!target?"no-moving-target":drivenMm!==demandMm?"insufficient-throw":
      !rocker && quarterReturn<=0?"rod-return-unproved":total4>4*limit?"drive-budget-unproved":null;
    const status=!target || drivenMm!==demandMm?"short":stop?"not proven":"met";
    capabilities[action]=status;
    // Project 4/5 input on the quadrant; x is the nonnegative root
    // of (5r)^2−(4r)^2. These integer products have no rounding.
    const pinX5=rocker || button ? null : 3*travelMm, signedInput5=sense*4*travelMm;
    if (pinX5!==null && pinX5*pinX5+signedInput5*signedInput5!==25*travelMm*travelMm)
      throw Error("off profile");
    const atFourFifths={pinX5,signedInput5,delivered5:target&&!miss?4*demandMm:0};
    traces.push({action,source,sense,receiver,travelMm,gapMm,reduction,target,demandMm,atFourFifths,
      riseMm,drivenMm,endGapMm:miss?gapMm-travelMm:0,returnReserveN:rocker?null:quarterReturn/4,
      effort:effort4/4,unit:rocker?"N@dog":button?"N":"Nmm",total:total4/4,limit,stop,status});
  }
  const fault = traces.find(t=>t.status==="short") ?? traces.find(t=>t.stop!==null);
  const declared={schema:"mutiny.spatial/2",kind:"m029-controls",input:q,capabilities,
    status:fault?.status??"met",stop:fault?fault.action+":"+fault.stop:null};
  return {declared,witness:{dog,traces}};
}
export function checkLockControls(value:unknown,expected?:Question):boolean {
  try {
    const q=(value as {input:Question}).input;
    if (!valid(q) || (expected!==undefined && !same(q,expected))) return false;
    const {declared,witness}=reconstruct(q);
    return same(value,{...declared,witness,declaredDigest:hash(declared),storedDigest:hash(witness)});
  } catch { return false; }
}
