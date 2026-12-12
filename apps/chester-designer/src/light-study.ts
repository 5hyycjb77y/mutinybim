import type { ModelViewer3D } from "@permitzip/bim-viewer-3d";
import type { House } from "./house";
import { FLOORS, WALLS, roomSlab, roomWallFaces } from "./finishes";
import { finishNames, floorFinish, mountFinishMaps } from "./light-finishes";
import { mountLightPanel, walkLight, type LightControlsSource, type Study } from "./light-controls";
import { mountLightScene } from "./light-scene";
import { pictureCaption, takePicture } from "./light-picture";
import { estimateRoomSun, type RoomSunEstimate } from "./room-daylight";
import type { SunSite } from "./sun-position";

export function changeSurface(house: House, room: string, surface: "floor" | "wall", material: string) {
  if (surface === "floor") {
    const slab = roomSlab(house, room);
    if (!slab || !FLOORS().some(s => s.id === material)) return { ok: false, error: "No matching floor for this room." };
    return house.setValues([slab.id], floorFinish(house.el(slab.id).thickness, material), "floor finish");
  }
  const faces = roomWallFaces(house, room);
  if (!faces.length || !WALLS().some(s => s.id === material)) return { ok: false, error: "No matching wall faces for this room." };
  const groups = new Map<string, string[]>();
  for (const f of faces) groups.set(f.key, [...(groups.get(f.key) ?? []), f.id]);
  return house.apply([...groups].map(([key, ids]) => ({
    type: "set_element_values", elementIds: ids, values: { [key]: material },
  })), "wall finish", faces.map(f => f.id), { allowNew: true });
}

export function installLightStudy(viewer: ModelViewer3D, house: House, site: SunSite,
  panel: HTMLElement, selectedRoom: () => string, selection: () => string | null) {
  const scene = mountLightScene(viewer, house, site);
  mountFinishMaps(viewer, house);
  const listeners = new Set<() => void>();
  let current: Study = { month: 6, day: 21, hour: 9, tint: "warm" };
  let queued = 0;
  function refresh() {
    if (queued) cancelAnimationFrame(queued);
    queued = 0;
    scene.update(current, current.tint);
  }
  const cameraRoom = () => {
    const eye = (viewer as unknown as { camera(): { position: { x: number; z: number } } }).camera().position;
    return house.roomAt({ x: eye.x, y: -eye.z });
  };
  const source: LightControlsSource = {
    site, compact: scene.compact, count: scene.count, incomplete: () => scene.context().incomplete,
    read: () => current,
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    change(next) {
      current = next;
      listeners.forEach(fn => fn());
      if (!queued) queued = requestAnimationFrame(refresh);
    },
    finish(surface, material) {
      const room = cameraRoom();
      if (!room) return "Stand inside a modelled room first.";
      const edited = changeSurface(house, room.id, surface, material);
      return edited.ok ? "Finish changed. Undo restores it." : "This surface could not be changed here.";
    },
    snapshot() {
      refresh();
      const scheme = (window as Window & { chester?: { schemeName?: unknown } }).chester?.schemeName;
      const roomId = viewer.gameWalking() ? cameraRoom()?.id : selectedRoom();
      return takePicture(viewer, pictureCaption(scheme, current,
        finishNames(house, roomId ?? "", selection())), scene.compact());
    },
  };
  refresh();
  const showWalk = walkLight(panel, source);
  viewer.onGameWalkChange(on => { showWalk(on); refresh(); });
  house.on(() => {
    refresh();
    current = { ...current };
    listeners.forEach(fn => fn());
  });
  let last: House["raw"] | undefined, rows: RoomSunEstimate[] = [];
  return {
    read: source.read,
    render(host: HTMLElement) {
      if (last !== house.raw) {
        refresh();
        last = house.raw;
        rows = estimateRoomSun(site, scene.context());
      }
      mountLightPanel(host, source, rows);
    },
  };
}
