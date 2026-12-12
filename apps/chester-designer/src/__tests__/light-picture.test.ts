import * as THREE from "three";
import type { ModelViewer3D } from "@permitzip/bim-viewer-3d";
import { pictureCaption, pictureSize, takePicture } from "../light-picture";
import { SEASONS } from "../light-time";

it("captions only the active starter, modelled solar time and whitelisted finishes", () => {
  const date = SEASONS[1];
  const caption = pictureCaption("Open plan", date, ["Oak boards", "Soft white paint", "Oak boards", "part-private"]);
  expect(caption).toEqual(["519 Chester · Open plan", "Modelled · 21 Jun · 9:00 am solar time", "Oak boards · Soft white paint"]);
  expect(pictureCaption("private text", date, ["material.id", "private text"])).toEqual([
    "519 Chester · Custom scheme", caption[1], "Finishes unspecified",
  ]);
  expect(() => pictureCaption(null, { ...date, month: 20 }, [])).toThrow();
});

it("retains aspect and bounds memory in portrait and landscape", () => {
  expect(pictureSize(375, 812, 2048)).toEqual({ width: 946, height: 2048 });
  expect(pictureSize(1024, 768, 2560)).toEqual({ width: 2560, height: 1920 });
  expect(() => pictureSize(0, 768, 2560)).toThrow();
});

it("restores the drawing buffer and wakes the camera after a failed frame", async () => {
  jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  const renderer = {
    getContext: () => ({ isContextLost: () => false }),
    getSize: () => new THREE.Vector2(375, 812), getViewport: () => new THREE.Vector4(),
    getPixelRatio: () => 2, getRenderTarget: () => null, capabilities: { maxTextureSize: 4096 },
    setViewport: jest.fn(), setRenderTarget: jest.fn(), setDrawingBufferSize: jest.fn(),
    render: () => { throw new Error("No frame"); },
  };
  const viewer = { camera: () => new THREE.PerspectiveCamera(), getMode: () => "3d", renderer, renderDirty: false };
  await expect(takePicture(viewer as unknown as ModelViewer3D, [], true)).rejects.toThrow("No frame");
  expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(375, 812, 2);
  expect(viewer.renderDirty).toBe(true);
});
