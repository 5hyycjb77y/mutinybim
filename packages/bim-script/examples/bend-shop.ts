// SPDX-License-Identifier: Apache-2.0
import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

type Vec = [number, number, number];
const vadd = (a: Vec, b: Vec): Vec => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const vmul = (a: Vec, s: number): Vec => [a[0]*s, a[1]*s, a[2]*s];
const vsub = (a: Vec, b: Vec): Vec => vadd(a, vmul(b, -1));
const dot = (a: Vec, b: Vec) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a: Vec,b: Vec): Vec => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const vnorm = (a: Vec) => Math.sqrt(dot(a,a));
const unit = (a: Vec): Vec => vmul(a, 1/vnorm(a));
const rad = Math.PI/180;
function spin(v: Vec, axis: Vec, deg: number): Vec {
  const cos = Math.cos(deg*rad), sin = Math.sin(deg*rad);
  return vadd(vadd(vmul(v,cos),vmul(cross(axis,v),sin)),vmul(axis,dot(axis,v)*(1-cos)));
}
function programFromCentreline() {
  // Editable synthetic source centreline: five vertices and three corner radii.
  // Only the standalone contact coupon is placed in the model.
  const radius = 84, lead = 640, middle = 740, leg = 560, tail = 470;
  const v1: Vec = [lead+radius,0,0];
  const v2: Vec = [v1[0],middle+radius+radius/Math.sqrt(3),0];
  const v3 = vadd(v2,vmul([0,0.5,Math.sqrt(3)/2],leg+radius+radius/Math.sqrt(3)));
  const vertices: Vec[] = [[0,0,0],v1,v2,v3,[v3[0]-tail-radius,v3[1],v3[2]]];
  const bends = vertices.slice(1,-1).map((v,i)=>{
    const u=unit(vsub(v,vertices[i]!)), end=unit(vsub(vertices[i+2]!,v)), n=unit(cross(u,end));
    const angle=Math.acos(Math.max(-1,Math.min(1,dot(u,end))))/rad, setback=radius*Math.tan(angle*rad/2);
    return {u,n,angle,a:vsub(v,vmul(u,setback)),b:vadd(v,vmul(end,setback))};
  });
  const program = bends.map((b,i)=>{
    const prev=bends[i-1];
    const Y=dot(vsub(b.a,prev?.b??vertices[0]!),b.u);
    const B=prev?Math.atan2(dot(cross(b.n,prev.n),b.u),dot(b.n,prev.n))/rad:0;
    const springback=b.angle*(2.5/90);
    return {step:i+1,Y,B,C:b.angle+springback,springback,r:radius};
  });
  let p=vertices[0]!, u=bends[0]!.u, n=bends[0]!.n;
  const rebuilt=program.map(s=>{
    n=spin(n,u,-s.B);
    const theta=(s.C-s.springback)*rad, a=vadd(p,vmul(u,s.Y));
    const b=vadd(a,vadd(vmul(u,s.r*Math.sin(theta)),vmul(cross(n,u),s.r*(1-Math.cos(theta)))));
    p=b;u=spin(u,n,s.C-s.springback);
    return [a,b];
  });
  const maxTangentErrorMm=Math.max(...bends.flatMap((b,i)=>[vnorm(vsub(b.a,rebuilt[i]![0]!)),vnorm(vsub(b.b,rebuilt[i]![1]!))]));
  return {lengthUnit:"mm",angleUnit:"deg",tooling:"synthetic 42 mm OD × 2 mm wall",appliesToMachine:false,verticesMm:vertices,
    bendRadiiMm:[radius,radius,radius],program,maxTangentErrorMm,tangentToleranceMm:0.1};
}

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Synthetic rotary-draw bender: turn a single rigid tube-leg coupon past a lubricant stand. This checks collision geometry, not metal forming or machine operation." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "Level 1", elevation: units.mm(0) });
    const length = 640, width = 42, height = 42;
    const moving = parts.part("Bend Shop", { type: "Straight leg coupon", category: "generic" })
      .planSymbol([{ kind: "rect", center: [0, 0], size: [length, width] }])
      .box({ length: units.mm(length), width: units.mm(width), height: units.mm(height) }).build();
    const plainBox = (type: string, l: number, w: number, h: number) => ({
      familyName: "MP cross-check", typeName: type, category: "generic" as const,
      typeParams: [], typeValues: {}, instanceParams: [], connectors: [],
      geometry: [{ kind: "box" as const, center: [0, 0, h / 2] as [number, number, number], size: [l, w, h] as [number, number, number] }],
      symbol: [{ kind: "rect" as const, center: [0, 0] as [number, number], size: [l, w] as [number, number] }],
      tagFields: ["mark"], source: { kind: "builtin" as const, libraryVersion: "mp" },
    });
    const position = { x: -70320, y: -65084 };
    const offsetMm = 979, rotationDeg = 0;
    const localPivot = [320, 84, 0] as [number, number, number];
    const localAxis = [0, 0, -1] as [number, number, number];
    const stand = { length: 140, width: 140, height: 1200,
      position: { x: -70395, y: -64724 }, offsetMm: 0, rotationDeg: 0 };
    ctx.edit({ type: "place_part", partId: "bend-shop-leg", typeId: "bend-shop-leg-type", levelId,
      partType: moving, position, offsetMm, rotationDeg, mark: "BS-L1" });
    ctx.edit({ type: "place_part", partId: "bend-shop-stand", typeId: "bend-shop-stand-type", levelId,
      partType: plainBox("Fixed lubricant stand", stand.length, stand.width, stand.height),
      position: stand.position, offsetMm: stand.offsetMm, rotationDeg: stand.rotationDeg, mark: "BS-S1" });
    ctx.label("Turn the leg through the synthetic stand");
    const run = () => checks.move(ctx, { partId: "bend-shop-leg", kind: "turn", localAxis,
      localPivot: [units.mm(localPivot[0]), units.mm(localPivot[1]), units.mm(localPivot[2])],
      from: units.deg(0), to: units.deg(90) });
    const brief = (a: ReturnType<typeof run>) => ({ state:a.state, firstContactDeg:a.firstContactDeg,
      witness:a.contacts[0] ?? null, minimumClearance:a.minimumClearance, unresolved:a.unresolvedEvidence.slice(0,3) });
    const catchResult = brief(run());
    ctx.edit({ type: "move_elements", ids: ["bend-shop-stand"], delta: { x: 0, y: 679 } });
    const repair = brief(run());
    ctx.report("Straight leg", { catch: catchResult, movedStand: repair });
    ctx.report("Drawn centreline and synthetic program", programFromCentreline());
    ctx.report("xcheck", { units: { length: "mm", angle: "deg" }, moving: { length, width, height, position, offsetMm, rotationDeg },
      motion: { kind:"turn", localAxis, localPivot, from:0, to:90 }, obstacles:[stand] });
  },
});
