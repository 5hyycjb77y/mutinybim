// Render this view: the job rides in the GLB's asset.extras, and the geometry bytes come through untouched.
import { packJob, readJob, moodsFor, sceneToModelMm, jobFileName, slug, QUALITY, type RenderJob } from "../render-job";
import { sunAt, daylight } from "../sun";

/** A tiny valid GLB: JSON chunk + a 6-byte BIN chunk (padded to 8). */
function glb(json: object, bin: number[]): Uint8Array {
  const t = new TextEncoder().encode(JSON.stringify(json)), jl = (t.length + 3) & ~3, bl = (bin.length + 3) & ~3, total = 12 + 8 + jl + 8 + bl;
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true); out.set(t, 20); out.fill(0x20, 20 + t.length, 20 + jl);
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004e4942, true); out.set(bin, 28 + jl);
  return out;
}
const site = { latBandDeg: 40, trueNorthDeg: 0 };
const light = { month: 9, day: 21, hour: 10.5 };
const job = (): RenderJob => {
  const s = sunAt(site, light.month, light.day, light.hour);
  return {
    version: 1, app: "519-chester-designer", createdAt: "2026-12-11T10:20:30.000Z", label: "family-kitchen-after", pair: { key: "k", side: "after" },
    camera: { eyeMm: [1, 2, 1600], targetMm: [1, 4002, 1600], fovDegVertical: 45, aspect: 1.5, walking: true },
    sun: { ...light, hourSunTime: light.hour, azimuthDeg: s.azimuthDeg, elevationDeg: s.elevationDeg, trueNorthDeg: 0 },
    moods: moodsFor(site, light, sunAt, daylight(site, light.month, light.day)[1], s),
    rooms: [{ name: "Family / kitchen", outline: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }], ceilingM: 2.4384, areaM2: 8 }],
    design: { elements: 3, roofShown: true }, quality: QUALITY,
  };
};

test("packJob writes the job into asset.extras and keeps the binary chunk", () => {
  const src = glb({ asset: { version: "2.0", generator: "three" }, buffers: [{ byteLength: 6 }] }, [1, 2, 3, 4, 5, 6]);
  const out = packJob(src, job());
  const dv = new DataView(out.buffer, out.byteOffset);
  expect(dv.getUint32(8, true)).toBe(out.byteLength);
  expect(out.byteLength % 4).toBe(0);
  expect(readJob(out)).toEqual(job());
  const jl = dv.getUint32(12, true), bin = out.subarray(28 + jl, 28 + jl + 6);
  expect([...bin]).toEqual([1, 2, 3, 4, 5, 6]);
  const json = JSON.parse(new TextDecoder().decode(out.subarray(20, 20 + jl)));
  expect(json.asset.generator).toBe("three");
  expect(readJob(src)).toBeNull();
});

test("moods: dusk is low in the western sky, lights-on is after dark", () => {
  const m = job().moods;
  expect(m.day.elevationDeg).toBeGreaterThan(20);
  expect(m.dusk.elevationDeg).toBeGreaterThan(-1);
  expect(m.dusk.elevationDeg).toBeLessThan(6);
  expect(m.dusk.azimuthDeg).toBeGreaterThan(225);
  expect(m["lights-on"].elevationDeg).toBeLessThan(-6);
});

test("scene metres to model millimetres, and a clean file name", () => {
  expect(sceneToModelMm({ x: 1, y: 1.6, z: -2 })).toEqual([1000, 2000, 1600]);
  expect(slug("Family / kitchen")).toBe("family-kitchen");
  expect(jobFileName(job())).toBe("519-chester-render-family-kitchen-after-2026-12-11-10-20.glb");
});

test("the draft is quick and the final is big", () => {
  expect(QUALITY.draft).toEqual({ res: [600, 400], samples: 32 });
  expect(QUALITY.final.res).toEqual([2400, 1600]);
});
