// The shower in the 3D view: tile with real grout lines, glass, the fixtures in her finish, and the water's arcs. Drawn
// into the viewer's scene from the derived geometry (the Mutiny part carries the same solids for checking). Every
// material can take clipping planes, so two showers can share the view with a wipe between them (A | B).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { T, IN, type Derived, type ShowerDesign } from "./shower";

const METAL: Record<string, { color: string; rough: number; metal: number }> = {
  chrome: { color: "#dfe3e8", rough: 0.12, metal: 1 }, black: { color: "#1d1d1f", rough: 0.55, metal: 0.6 },
  nickel: { color: "#bdb6aa", rough: 0.32, metal: 1 }, brass: { color: "#c19a5b", rough: 0.3, metal: 1 },
};
/** Tile colours over the material's own: a glaze, not a different stone. */
export const GLAZE: Record<string, string> = { sage: "#a9b8a0", clay: "#c9876a", sea: "#8fb9b5", ink: "#2f3a4a" };
const GROUT: Record<string, string> = { white: "#f4f1ea", grey: "#a49c90", charcoal: "#3b3835" };
/** Tile module in inches: [tile width, tile height, offset rows (running bond)]. */
const TILES: Record<string, [number, number, boolean]> = { subway: [12, 3, true], large: [24, 12, true], zellige: [4, 4, false], slab: [48, 96, false] };

const texCache = new Map<string, THREE.Texture>();
function tileTexture(base: string, grout: string, tile: string): THREE.Texture {
  const key = `${base}|${grout}|${tile}`; const had = texCache.get(key); if (had) return had;
  const [tw, th, bond] = TILES[tile] ?? TILES.subway, px = 512, mw = bond ? tw : tw, mh = bond ? th * 2 : th, sx = px / mw, sy = px / mh;
  const c = document.createElement("canvas"); c.width = px; c.height = px; const g = c.getContext("2d")!;
  g.fillStyle = GROUT[grout] ?? GROUT.white; g.fillRect(0, 0, px, px);
  const gl = tile === "slab" ? 0.06 : 0.125, base3 = new THREE.Color(base);
  const draw = (x: number, y: number, w: number, h: number, k: number) => {
    const shade = base3.clone().offsetHSL(0, 0, ((k * 37) % 7 - 3) * (tile === "zellige" ? 0.018 : 0.006));
    g.fillStyle = `#${shade.getHexString()}`; g.fillRect((x + gl / 2) * sx, (y + gl / 2) * sy, (w - gl) * sx, (h - gl) * sy);
  };
  if (bond) { draw(0, 0, tw, th, 1); draw(-tw / 2, th, tw, th, 2); draw(tw / 2, th, tw, th, 3); } else draw(0, 0, tw, th, 1);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.userData.module = [mw, mh]; texCache.set(key, t); return t;
}

export interface ShowerLook { color: (materialId: string) => string; water: boolean; clip?: THREE.Plane[] }

/** One shower as a group, placed in the house by the shower's own frame (inches local → scene metres). */
export function showerGroup(design: ShowerDesign, d: Derived, look: ShowerLook): THREE.Group {
  const g = d.geo, f = d.frame, root = new THREE.Group(), inner = new THREE.Group();
  root.name = `shower-${design.room}`; root.add(inner);
  // Local x along the back wall, y out from it, z up (inches) → scene (x, up, -y) metres.
  const m = new THREE.Matrix4().set(
    f.along.x * IN, f.inward.x * IN, 0, f.origin.x,
    0, 0, IN, 0,
    -f.along.y * IN, -f.inward.y * IN, 0, -f.origin.y,
    0, 0, 0, 1);
  inner.matrixAutoUpdate = false; inner.matrix.copy(m);
  const clip = look.clip;
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ ...o, clippingPlanes: clip, side: THREE.DoubleSide });
  const tileMat = (id: string, w: number, h: number) => {
    const glaze = id === wall ? GLAZE[design.finish.colour ?? ""] : undefined;
    const tex = tileTexture(glaze ?? look.color(id), design.finish.grout, design.finish.tile).clone(); const [mw, mh] = tex.userData.module as [number, number];
    tex.repeat.set(w / mw, h / mh); tex.needsUpdate = true;
    return std({ map: tex, roughness: /marble|quartz/.test(id) ? 0.18 : 0.35, metalness: 0 });
  };
  const met = METAL[design.finish.metal] ?? METAL.chrome, metal = std({ color: met.color, roughness: met.rough, metalness: met.metal });
  const glass = new THREE.MeshPhysicalMaterial({ color: "#cfe7ef", roughness: 0.04, metalness: 0, transparent: true, opacity: 0.32, side: THREE.DoubleSide, clippingPlanes: clip, depthWrite: false });
  const dark = std({ color: "#2a2724", roughness: 0.6 });
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(x1 - x0, 0.05), Math.max(y1 - y0, 0.05), Math.max(z1 - z0, 0.05)), mat);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); mesh.castShadow = mesh.receiveShadow = true; inner.add(mesh); return mesh;
  };
  const cyl = (x: number, y: number, z: number, r: number, h: number, axis: "x" | "y" | "z", mat: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28), mat);
    if (axis === "z") mesh.rotation.x = Math.PI / 2; else if (axis === "x") mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, z); inner.add(mesh); return mesh;
  };
  const lip = g.tub ? T.tubH : g.curbless ? 0 : T.curbH, wall = design.finish.wall, floor = design.finish.floor;
  // Tile on the three walls, a hair proud; the floor; the curb, end wall and seat in wall tile.
  box(0, g.w, 0, 0.3, lip > 1 ? 0 : 0, 80, tileMat(wall, g.w, 80));
  box(g.w - 0.3, g.w, 0, g.d, 0, 80, tileMat(wall, g.d, 80));
  if (!g.stub) box(0, 0.3, 0, g.d, 0, 80, tileMat(wall, g.d, 80));
  if (g.tub) {
    box(0, g.w, 0, g.d, 0, T.tubH, std({ color: "#f7f6f2", roughness: 0.15 }));
    box(3, g.w - 3, 3, g.inside, T.tubH - 0.2, T.tubH + 0.05, std({ color: "#e8eef0", roughness: 0.05 }));
  } else {
    box(0, g.w, 0, g.inside, 0, g.curbless ? 0.3 : 1, tileMat(floor, g.w, g.inside));
    if (!g.curbless) box(0, g.w, g.inside, g.d, 0, T.curbH, tileMat(wall, g.w, T.curbH));
  }
  if (g.stub) box(-T.stub, 0, 0, g.d, 0, T.ceiling - 1, tileMat(wall, g.d, 80));
  if (g.bench && g.bench.kind !== "recessed") {
    const xs = g.bench.ring.map(p => p.x), ys = g.bench.ring.map(p => p.y), corner = g.bench.kind === "corner";
    box(Math.min(...xs), corner ? 11 : Math.max(...xs), Math.min(...ys), corner ? 11 : Math.max(...ys), 0, g.bench.h, tileMat(wall, 16, g.bench.h));
  }
  if (g.bench?.kind === "recessed") box(0.1, 0.5, 2, Math.min(g.inside - 2, 30), 0, g.bench.h, dark);
  if (g.niche) {
    if (g.niche.wall === "back") { box(g.niche.at, g.niche.at + g.niche.w, 0.3, 0.45, g.niche.z, g.niche.z + g.niche.h, dark); box(g.niche.at, g.niche.at + g.niche.w, 0.3, 3, g.niche.z + g.niche.h / 2 - 0.25, g.niche.z + g.niche.h / 2 + 0.25, tileMat(wall, 12, 1)); }
    else box(g.w - 0.45, g.w - 0.3, g.niche.at, g.niche.at + g.niche.w, g.niche.z, g.niche.z + g.niche.h, dark);
  }
  // Glass: each panel, with a slim channel in her metal at the bottom.
  for (const p of g.panels) {
    const off = p.kind === "leaf" && design.glass === "slider" ? 0.6 : 0, x0 = Math.max(0, p.x0), x1 = Math.min(g.w, p.x1);
    const pane = box(x0, x1, g.front - 0.19 + off, g.front + 0.19 + off, lip, T.glassTop, glass); pane.castShadow = false;
    box(x0, x1, g.front - 0.35 + off, g.front + 0.35 + off, lip, lip + 0.6, metal);
    if (p.kind === "leaf") cyl(design.glass === "hinged" ? x1 - 3 : x0 + 3, g.front + 1.2 + off, 44, 0.4, 14, "z", metal);
  }
  if (design.glass === "slider") box(0, g.w, g.front - 0.4, g.front + 1.2, T.glassTop, T.glassTop + 0.8, metal);
  // Fixtures in her finish: valve, rain head on its arm, handheld on a bar, body sprays; the drain.
  cyl(g.w - 0.4, g.inside * 0.5, 40, 3.2, 0.5, "x", metal); box(g.w - 2.4, g.w - 0.5, g.inside * 0.5 - 0.3, g.inside * 0.5 + 0.3, 40.5, 41.1, metal);
  for (const o of g.outlets) {
    const [x, y, z] = o.at;
    if (o.kind === "rain") { cyl(x, y, z, 5, 0.5, "z", metal); box(x - 0.4, x + 0.4, 0, y, z + 3.4, z + 4.2, metal); cyl(x, y, z + 1.9, 0.4, 3.4, "z", metal); }
    else if (o.kind === "hand") { cyl(g.w - 1.2, y, 54, 0.45, 26, "z", metal); const h = cyl(g.w - 2.2, y, 52, 1.3, 1.2, "x", metal); h.rotation.y = 0.5; }
    else cyl(g.w - 0.5, y, z, 1.1, 0.6, "x", metal);
  }
  if (g.drain.kind === "point") { if (!g.tub) cyl(g.drain.at.x, g.drain.at.y, 1.05, g.drain.r, 0.15, "z", metal); }
  else { const r = g.drain.rect; box(r.x0, r.x1, r.y0, r.y1, 1.0, 1.15, metal); }
  // The water: blue stays in, orange gets out.
  if (look.water) {
    // Thin tubes, not lines: the realistic renderer draws meshes. One merged mesh per colour.
    const add = (lines: typeof d.splash.lines, color: string, opacity: number) => {
      const parts: THREE.BufferGeometry[] = [];
      for (const l of lines) {
        const pts: THREE.Vector3[] = []; for (let i = 0; i + 2 < l.pts.length; i += 3) pts.push(new THREE.Vector3(l.pts[i], l.pts[i + 1], l.pts[i + 2]));
        const keep = pts.filter((_p, i) => i === 0 || i === pts.length - 1 || i % Math.max(1, Math.floor(pts.length / 14)) === 0);
        if (keep.length < 2 || keep[0].distanceTo(keep[keep.length - 1]) < 0.5) continue;
        parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(keep), Math.min(24, keep.length * 2), 0.12, 3, false));
      }
      if (!parts.length) return;
      const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, clippingPlanes: clip }));
      for (const p of parts) p.dispose();
      mesh.castShadow = mesh.receiveShadow = false; mesh.name = "water"; inner.add(mesh);
    };
    add(d.splash.lines.filter(l => !l.out), "#3d9bd9", 0.5); add(d.splash.lines.filter(l => l.out), "#e0683f", 0.95);
  }
  return root;
}

export function disposeGroup(g: THREE.Object3D) {
  g.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []; for (const x of mats) { (x as any).map?.dispose?.(); x.dispose(); } });
  g.parent?.remove(g);
}

/** The wipe: a plane through the camera and a vertical line on screen at `at` (0 left … 1 right). A keeps the left. */
export function wipePlanes(camera: THREE.Camera, at: number): { a: THREE.Plane; b: THREE.Plane } {
  const ndc = at * 2 - 1, eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const p1 = new THREE.Vector3(ndc, -1, 0.5).unproject(camera), p2 = new THREE.Vector3(ndc, 1, 0.5).unproject(camera);
  const a = new THREE.Plane().setFromCoplanarPoints(eye, p2, p1);
  const left = new THREE.Vector3(ndc - 0.5, 0, 0.5).unproject(camera);
  if (a.distanceToPoint(left) < 0) a.negate();
  return { a, b: a.clone().negate() };
}
