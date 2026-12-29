import { p3, type P3 } from "@permitzip/bim-lint";

/** Where a part has got to, as a rigid move from where the model has it. */
export interface RigidMove {
  readonly point: (p: P3) => P3;
  /** Directions turn and don't shift. */
  readonly vector: (v: P3) => P3;
  /** How far every point rose. Null once the part has tilted, when no one height describes it. */
  readonly riseMm: number | null;
}
export function slid(along: P3, mm: number): RigidMove {
  return { point: p => p3(p.x + along.x*mm, p.y + along.y*mm, p.z + along.z*mm), vector: v => v, riseMm: along.z*mm };
}

/** Quarter turns are exact, so squarely placed parts stay square. */
const QUARTERS = new Map([[0, [1, 0]], [90, [0, 1]], [180, [-1, 0]], [270, [0, -1]]] as const);
function cosSin(deg: number): readonly [cos: number, sin: number] {
  const within = ((deg % 360) + 360) % 360;
  const angle = within * Math.PI / 180;
  return (QUARTERS as ReadonlyMap<number, readonly [number, number]>).get(within) ?? [Math.cos(angle), Math.sin(angle)];
}

/** Counterclockwise when the axis, one unit long, points at the viewer. */
export function turned(pivot: P3, axis: P3, deg: number): RigidMove {
  const [c, s] = cosSin(deg), { x: ax, y: ay, z: az } = axis;
  const upright = ax === 0 && ay === 0;
  const vector = (v: P3): P3 => {
    // An upright turn changes no height, not even by rounding.
    if (upright) return p3(v.x*c - az*v.y*s, v.y*c + az*v.x*s, v.z);
    const along = (ax*v.x + ay*v.y + az*v.z) * (1 - c);
    return p3(v.x*c + (ay*v.z - az*v.y)*s + ax*along, v.y*c + (az*v.x - ax*v.z)*s + ay*along, v.z*c + (ax*v.y - ay*v.x)*s + az*along);
  };
  return { vector, riseMm: upright ? 0 : null, point: p => {
    const r = vector(p3(p.x - pivot.x, p.y - pivot.y, p.z - pivot.z));
    return p3(pivot.x + r.x, pivot.y + r.y, upright ? p.z : pivot.z + r.z);
  } };
}

/** `next` after `before`. */
export function then(before: RigidMove | undefined, next: RigidMove): RigidMove {
  if (!before) return next;
  return { point: p => next.point(before.point(p)), vector: v => next.vector(before.vector(v)),
    riseMm: before.riseMm === null || next.riseMm === null ? null : before.riseMm + next.riseMm };
}
