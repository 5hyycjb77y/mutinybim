import * as THREE from "three";
import type { ModelViewer3D } from "@permitzip/bim-viewer-3d";
import { FLOORS, WALLS, PIECES } from "./finishes";
import { daysIn, type SolarTime } from "./light-time";
import { clock } from "./sun";

const STARTERS = new Set(["Open plan", "Keep the wall, refresh", "Entertainer", "Quiet library"]);
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];

/** Treat scheme names, file content and model labels as private by default.
 * Only allow the known starter names and registered swatch display names. */
export function pictureCaption(scheme: unknown, time: SolarTime, finishes: string[]) {
  const design = !scheme ? "Current design" : typeof scheme === "string" && STARTERS.has(scheme) ? scheme : "Custom scheme";
  const palette = new Set([...FLOORS(), ...WALLS(), ...PIECES()].map(s => s.name));
  const swatches = [...new Set(finishes.filter(f => palette.has(f)))];
  const { day, month, hour } = time;
  if (!Number.isInteger(day) || day < 1 || day > daysIn(month) || !Number.isFinite(hour) || hour < 0 || hour >= 24) {
    throw new Error("Choose a day and solar time.");
  }
  return [
    `519 Chester · ${design}`,
    `Modelled · ${day} ${MONTHS[month - 1]} · ${clock(hour)} solar time`,
    swatches.length ? swatches.join(" · ") : "Finishes unspecified",
  ];
}

export function pictureSize(width: number, height: number, maxSide: number) {
  if (![width, height, maxSide].every(n => Number.isFinite(n) && n > 0)) throw new Error("Open a visible view first.");
  const factor = maxSide / Math.max(width, height);
  return { width: Math.max(1, Math.round(width * factor)), height: Math.max(1, Math.round(height * factor)) };
}

export interface Picture { file: File; caption: string; preview: string }

/** Render the live scene directly into a larger drawing buffer at the same
 * aspect ratio. Avoid screen capture, DOM labels, metadata or model exports.
 * Restore the viewer synchronously before yielding to the PNG encoder. */
export async function takePicture(viewer: ModelViewer3D, lines: readonly string[], compact: boolean): Promise<Picture> {
  const { renderer, scene } = viewer;
  if (viewer.getMode() !== "3d" || renderer.getContext().isContextLost()) throw new Error("Open the house view first.");
  const cam = (viewer as unknown as { camera(): THREE.Camera }).camera();
  const ratio = renderer.getPixelRatio(), previous = renderer.getSize(new THREE.Vector2());
  const target = renderer.getRenderTarget(), viewport = renderer.getViewport(new THREE.Vector4());
  const { width, height } = pictureSize(previous.x, previous.y,
    Math.min(compact ? 2048 : 2560, renderer.capabilities.maxTextureSize));
  const canvas = document.createElement("canvas");
  const scale = Math.min(width, height), font = Math.max(12, Math.round(scale / 36));
  canvas.width = width;
  canvas.height = height + Math.round(font * 5.5);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Picture tools are unavailable on this device.");
  try {
    renderer.setRenderTarget(null);
    renderer.setDrawingBufferSize(width, height, 1);
    renderer.render(scene, cam);
    ctx.drawImage(renderer.domElement, 0, 0, width, height);
  } finally {
    renderer.setDrawingBufferSize(previous.x, previous.y, ratio);
    renderer.setViewport(viewport);
    renderer.setRenderTarget(target);
    Object.assign(viewer, { renderDirty: true });
  }
  // The exported picture is a paper strip, deliberately independent of UI theme.
  ctx.fillStyle = "white";
  ctx.fillRect(0, height, width, canvas.height - height);
  ctx.fillStyle = "black";
  lines.forEach((line, i) => {
    ctx.font = `${i === 0 ? "600" : "400"} ${font}px system-ui, sans-serif`;
    ctx.fillText(line, font, height + font * (1.5 + i * 1.45), width - 2 * font);
  });
  const image = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("Could not encode this picture.")), "image/png"));
  const file = new File([image], "chester-view.png", { type: "image/png" });
  return { file, caption: lines.join("\n"), preview: URL.createObjectURL(file) };
}
