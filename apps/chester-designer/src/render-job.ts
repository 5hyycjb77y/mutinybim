// Render this view: what she sees, packed as one file for the path tracer. The file is the viewer's own GLB (the
// house as drawn, with its finishes and furniture, a wall she took out and its beam included) with the job in
// `asset.extras.chesterRenderJob`: the camera, the sun from the Light tab, and the rooms for the lights-on stills.
// Any glTF viewer opens it; the Colab runner (scripts/render/) reads the job and renders a draft, then the final.
// The app is static: the file saves through the same path as Save to file, and nothing is uploaded.
import type { Sun, SunSite } from "./sun";

export const JOB_KEY = "chesterRenderJob";
export const MOODS = ["day", "dusk", "lights-on"] as const;
export type Mood = typeof MOODS[number];

/** Model frame throughout: millimetres, X east, Y north, Z up (the frame Blender's glTF import lands in, in metres). */
export interface RenderJob {
  version: 1;
  app: "519-chester-designer";
  createdAt: string;
  /** A short label for the file and the stills ("family-kitchen-after"). */
  label: string;
  /** Same camera and sun, different design: stills that share a pair key belong side by side. */
  pair?: { key: string; side: "before" | "after" };
  camera: { eyeMm: [number, number, number]; targetMm: [number, number, number]; fovDegVertical: number; aspect: number; walking: boolean };
  /** Compass azimuth (clockwise from true north) and elevation; true north is `trueNorthDeg` counter-clockwise of +Y. */
  sun: { month: number; day: number; hourSunTime: number; azimuthDeg: number; elevationDeg: number; trueNorthDeg: number };
  /** The same day's sun just before sunset and well after it, for the dusk and lights-on stills. */
  moods: Record<Mood, { azimuthDeg: number; elevationDeg: number; hourSunTime: number }>;
  /** Room outlines (m) and a ceiling height (m), so the lights-on still can hang a stand-in light in each room. */
  rooms: { name: string; outline: { x: number; y: number }[]; ceilingM: number; areaM2: number }[];
  /** What the design holds that the still should say (a wall taken out and its beam). */
  design: { elements: number; roofShown: boolean; opened?: { wall: string; beam?: string } };
  quality: { draft: { res: [number, number]; samples: number }; final: { res: [number, number]; samples: number } };
}

export const QUALITY: RenderJob["quality"] = { draft: { res: [600, 400], samples: 32 }, final: { res: [2400, 1600], samples: 1024 } };

/** three's scene (Y up, -Z north, metres) → model mm. */
export const sceneToModelMm = (p: { x: number; y: number; z: number }): [number, number, number] => [p.x * 1000, -p.z * 1000, p.y * 1000];

const pad4 = (n: number) => (n + 3) & ~3;
const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;

function chunks(glb: Uint8Array) {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error("not a GLB");
  let at = 12, json: any, bin: Uint8Array | undefined;
  while (at < glb.byteLength) {
    const len = dv.getUint32(at, true), type = dv.getUint32(at + 4, true), body = glb.subarray(at + 8, at + 8 + len);
    if (type === JSON_CHUNK) json = JSON.parse(new TextDecoder().decode(body));
    else if (type === BIN_CHUNK) bin = body;
    at += 8 + len;
  }
  if (!json) throw new Error("GLB has no JSON chunk");
  return { json, bin };
}

/** The viewer's GLB with the job written into `asset.extras`. Geometry and textures are untouched. */
export function packJob(glb: Uint8Array, job: RenderJob): Uint8Array {
  const { json, bin } = chunks(glb);
  json.asset = { ...json.asset, extras: { ...(json.asset?.extras ?? {}), [JOB_KEY]: job } };
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jLen = pad4(text.byteLength), bLen = bin ? pad4(bin.byteLength) : 0;
  const total = 12 + 8 + jLen + (bin ? 8 + bLen : 0);
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jLen, true); dv.setUint32(16, JSON_CHUNK, true);
  out.set(text, 20); out.fill(0x20, 20 + text.byteLength, 20 + jLen);
  if (bin) { const b = 20 + jLen; dv.setUint32(b, bLen, true); dv.setUint32(b + 4, BIN_CHUNK, true); out.set(bin, b + 8); }
  return out;
}

export function readJob(glb: Uint8Array): RenderJob | null {
  return chunks(glb).json.asset?.extras?.[JOB_KEY] ?? null;
}

export const jobFileName = (job: RenderJob) => `519-chester-render-${job.label}-${job.createdAt.slice(0, 16).replace(/[T:]/g, "-")}.glb`;

/** The three moods from the Light tab's day: her sun by day; dusk a little before sunset; lights-on after dark. */
export function moodsFor(site: SunSite, light: { month: number; day: number; hour: number }, sunAt: (s: SunSite, m: number, d: number, h: number) => Sun, sunset: number, day: Sun): RenderJob["moods"] {
  const at = (h: number) => { const s = sunAt(site, light.month, light.day, h); return { azimuthDeg: s.azimuthDeg, elevationDeg: s.elevationDeg, hourSunTime: h }; };
  return { day: { azimuthDeg: day.azimuthDeg, elevationDeg: day.elevationDeg, hourSunTime: light.hour }, dusk: at(sunset - 0.25), "lights-on": at(Math.min(23.5, sunset + 1.5)) };
}

export const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "view";
