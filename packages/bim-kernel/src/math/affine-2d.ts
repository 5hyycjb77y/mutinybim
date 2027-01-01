import type { Vec2 } from "../types";

/** 2D affine matrix `x' = a*x + b*y + tx`, `y' = c*x + d*y + ty`. */
export interface Affine2D {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly tx: number;
  readonly ty: number;
}

/** Apply a 2D affine transform to a single point. */
export function applyAffine2D(transform: Affine2D, point: Vec2): Vec2 {
  return {
    x: transform.a * point.x + transform.b * point.y + transform.tx,
    y: transform.c * point.x + transform.d * point.y + transform.ty,
  };
}

/** Apply the inner map first. Full coefficients preserve shear from rotated, unequal scales. */
export function composeAffine2D(outer: Affine2D, inner: Affine2D): Affine2D {
  return {
    a: outer.a * inner.a + outer.b * inner.c,
    b: outer.a * inner.b + outer.b * inner.d,
    c: outer.c * inner.a + outer.d * inner.c,
    d: outer.c * inner.b + outer.d * inner.d,
    tx: outer.a * inner.tx + outer.b * inner.ty + outer.tx,
    ty: outer.c * inner.tx + outer.d * inner.ty + outer.ty,
  };
}
