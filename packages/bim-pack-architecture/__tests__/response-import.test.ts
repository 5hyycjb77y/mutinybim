/** @jest-environment node */
import { earlyTrace, octaveDecay, readMonoWave } from "../src/response-import";

function wav(bits: number, floating = false) {
  const width = bits / 8;
  const b = Buffer.alloc(56 + 2 * width);
  b.write("RIFF");
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(floating ? 3 : 1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(44100, 24);
  b.writeUInt32LE(44100 * width, 28);
  b.writeUInt16LE(width, 32);
  b.writeUInt16LE(bits, 34);
  b.write("JUNK", 36);
  b.writeUInt32LE(3, 40);
  b.write("data", 48);
  b.writeUInt32LE(2 * width, 52);
  if (floating) {
    b.writeFloatLE(-0.25, 56);
    b.writeFloatLE(0.5, 60);
  } else {
    b.writeIntLE(-(2 ** (bits - 3)), 56, width);
    b.writeIntLE(2 ** (bits - 2), 56 + width, width);
  }
  return b;
}

it.each([[16, false], [24, false], [32, false], [32, true]] as const)("reads %i bits (float %s) with padding and no normalization", (bits, floating) => {
  const wave = readMonoWave(wav(bits, floating).buffer as ArrayBuffer);
  expect(wave.rateHz).toBe(44100);
  expect([...wave.samples]).toEqual([-0.25, 0.5]);
});

it("refuses ambiguous channels, invalid rates, broken frames, silence, non-finite samples and incomplete containers", () => {
  for (const mutate of [
    (b: Buffer) => b.writeUInt16LE(2, 22),
    (b: Buffer) => b.writeUInt32LE(0, 24),
    (b: Buffer) => b.writeUInt16LE(3, 32),
    (b: Buffer) => b.writeUInt32LE(10, 52),
    (b: Buffer) => b.fill(0, 56),
    (b: Buffer) => b.writeFloatLE(NaN, 56),
    (b: Buffer) => b.write("fLaC", 0),
    (b: Buffer) => b.writeUInt32LE(90, 4),
  ]) {
    const b = wav(32, true);
    mutate(b);
    expect(() => readMonoWave(b.buffer as ArrayBuffer)).toThrow();
  }
  expect(() => readMonoWave(new ArrayBuffer(0))).toThrow();
});

it("anchors to the explicit direct sample, even with a larger peak elsewhere, and distinguishes missing from zero", () => {
  const trace = earlyTrace([1, -0.2, 0, 0, 0, -0.7], 8000, 1);
  expect(trace.peaks.slice(0, 4)).toEqual([0.2, 0, 0.7, null]);
  expect(trace.peaks).toHaveLength(200);
  for (const index of [-1, 0.5, 3, NaN]) expect(() => earlyTrace([1, 0, 0], 8000, index)).toThrow();
  expect(() => earlyTrace([1, 0, 0], 8000, 1)).toThrow();
  expect(() => earlyTrace([1, Infinity], 48000, 0)).toThrow();
  const samples = new Float32Array(2401);
  samples[0] = 1;
  samples[2400] = 0.5;
  expect(earlyTrace(samples, 48000, 0).peaks.at(-1)).toBe(0);
});

const header = "band_hz,edt_s,t20_s,t30_s\r\n";
it("reads portable octave seconds without inventing missing bands", () => {
  expect(octaveDecay("\uFEFF" + header + "1000,0.34,,0.40\r\n125,,.65,\r\n")).toEqual([
    { bandHz: 125, edtSeconds: null, t20Seconds: 0.65, t30Seconds: null },
    { bandHz: 1000, edtSeconds: 0.34, t20Seconds: null, t30Seconds: 0.4 },
  ]);
});
it.each(["", "125,,,", "100,,0.4,", "125,,0,", "125,-1,,", "125,,.1,\n125,.2,,", "125,1ms,,", "125,,NaN,", "125,,1,2,3"])("rejects invalid decay row %s", (row) => {
  expect(() => octaveDecay(header + row)).toThrow();
});
it("rejects unknown units and large files", () => {
  expect(() => octaveDecay(header.replace("t20_s", "t20_ms") + "125,,650,")).toThrow();
  expect(() => octaveDecay(header + " ".repeat(4100))).toThrow();
});
