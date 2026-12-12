import { detectRoomsFromWalls, elementValues, measuredValue, type ModelState, type Vec2 } from "@permitzip/bim-kernel";

type Ring = readonly Vec2[];
const same = (a: Vec2, b: Vec2) => a.x === b.x && a.y === b.y;
const cross = (a: Vec2, b: Vec2, c: Vec2) => (b.x-a.x)*(c.y-a.y) - (c.x-a.x)*(b.y-a.y);
const side = (a: Vec2, b: Vec2, c: Vec2) => Math.sign(cross(a,b,c));
const next = (ring: Ring, i: number) => ring[(i+1)%ring.length]!;
function contact(a: Vec2, b: Vec2, c: Vec2, d: Vec2) {
  for (const k of ["x","y"] as const) {
    if (Math.max(a[k],b[k]) < Math.min(c[k],d[k]) || Math.max(c[k],d[k]) < Math.min(a[k],b[k])) return false;
  }
  return side(a,b,c)*side(a,b,d) <= 0 && side(c,d,a)*side(c,d,b) <= 0;
}
function inside(p: Vec2, r: Ring) {
  let winding = 0;
  r.forEach((a,i) => {
    const b = next(r,i);
    if (a.y <= p.y && b.y > p.y && cross(a,b,p) > 0) winding++;
    if (a.y > p.y && b.y <= p.y && cross(a,b,p) < 0) winding--;
  });
  return winding !== 0;
}

// Independent O(edges²) reference for small fixtures. Local coordinates avoid
// subtracting large, nearly equal world-coordinate products.
export function area(outer: Ring, holes: readonly Ring[] = []): number {
  const rings = [outer,...holes].map(r => r.length && same(r[0]!,r.at(-1)!) ? r.slice(0,-1) : r);
  let net = 0;
  for (const [index,r] of rings.entries()) {
    if (r.length < 3 || !r.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) throw Error("corners");
    let twice = 0;
    for (const [i,a] of r.entries()) {
      const b = next(r,i), c = next(r,i+1);
      if (same(a,b) || (cross(a,b,c) === 0 && (b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y) < 0)) throw Error("backtrack");
      twice += cross(r[0]!,a,b);
    }
    for (const [i,a] of r.entries()) {
      for (let j=i+2;j<r.length;j++) {
        if (i===0 && j===r.length-1) continue;
        if (contact(a,next(r,i),r[j]!,next(r,j))) throw Error("self-contact");
      }
    }
    if (!Number.isFinite(twice) || twice===0) throw Error("zero-area");
    for (let j=0;j<index;j++) {
      const other = rings[j]!;
      const hit = r.some((a,i) => other.some((b,k) => contact(a,next(r,i),b,next(other,k))));
      if (!j && (hit || !inside(r[0]!,other))) throw Error("escaped-hole");
      if (j && (hit || inside(r[0]!,other) || inside(other[0]!,r))) throw Error("nested-holes");
    }
    net += (index ? -1 : 1)*Math.abs(twice)/2;
  }
  if (!(net>0)) throw Error("net-area");
  return net / 1e6;
}

export function geometry(m: ModelState, plant = false) {
  let checked = 0;
  function inspect(id: string, outline: Ring, holes: readonly Ring[] | undefined, stated: number | null, proposal=false) {
    let expected: number;
    try { expected = area(outline, holes); } catch (e) { throw Error((e as Error).message + " " + id); }
    const tolerance = proposal ? Math.max(1e-9, Math.abs(stated ?? 0)*.005) : 1e-9 + expected*1e-10;
    if (stated === null || !Number.isFinite(stated) || Math.abs(stated + (plant ? 1 : 0) - expected)>tolerance) {
      throw Error("area " + JSON.stringify({id, expected, stated}));
    }
    checked++;
  }
  for (const el of elementValues(m.elements)) {
    if (el.kind === "level") {
      for (const p of detectRoomsFromWalls(m.elements,el.id)) inspect(p.key,p.outline,[],p.areaM2,true);
    } else if (el.kind === "space" && "outline" in el.bounds) {
      inspect(el.id,el.bounds.outline,[],measuredValue(m.elements,el.id,"qto.area"));
    } else if (el.kind === "ceiling" || el.kind === "slab" || el.kind === "room") {
      const holes = el.kind === "ceiling" ? el.holes : el.placement?.kind === "area" ? el.placement.holes : [];
      const q = measuredValue(m.elements,el.id,"qto.area");
      if (el.kind === "room" && el.areaSqM > 0) {
        area(el.outline,holes);
        if (q !== el.areaSqM) throw Error("room-stated " + el.id);
        checked++;
      } else inspect(el.id,el.outline,holes,q);
    }
  }
  return checked;
}
