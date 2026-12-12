import type { House } from "./house";
import type { ChesterViewer } from "./walk-viewer";
import { walkingDoors } from "./walk-doors";
import { houseWalkMap } from "./walk-house";
import { lookAround, walkInput, walkStep } from "./walk-input";
import { eyeHeight, type XY } from "./walk-map";
import { walkQuality, watchFrames } from "./walk-performance";
import { walkPanel } from "./walk-panel";
import { glide, walkRoute } from "./walk-route";
import { copyPose, validPose, viewpoints, type WalkPose, type WalkViews } from "./walk-views";

type WalkHost = {
  viewer: ChesterViewer; house: House; host: HTMLElement;
  choose(room: string): boolean; warn(message: string): void;
};

function turn(current: number, target: number, seconds: number) {
  const d = target - current;
  return current + Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-8 * seconds));
}

export function installWalk({ viewer, house, host, choose, warn }: WalkHost) {
  const store = viewpoints();
  let pose: WalkPose | null = null, path: XY[] = [], facing: WalkPose | null = null;
  let map = houseWalkMap(house), lastModel = house.raw;
  let motion: ReturnType<typeof viewer.beginCameraMotion> = null;
  let panel: ReturnType<typeof walkPanel> | undefined, controls: ReturnType<typeof walkInput> | undefined;
  let doors: ReturnType<typeof walkingDoors> | undefined;
  let quality: ReturnType<typeof walkQuality> | undefined, meter: ReturnType<typeof watchFrames> | undefined;
  let frame = 0, last = 0;
  function notice(message: string) {
    if (panel) panel.notice(message);
    else warn(message);
    return false;
  }
  function stop() {
    if (!motion) return;
    cancelAnimationFrame(frame);
    meter?.dispose();
    meter = undefined;
    quality?.dispose();
    quality = undefined;
    motion.release();
    motion = null;
    pose = facing = null;
    path = [];
    viewer.afterDraw = undefined;
    panel?.dispose();
    panel = undefined;
    doors?.dispose();
    doors = undefined;
    viewer.visiting();
  }
  function show() {
    if (!pose || !motion) return;
    const { x, y, yaw, pitch } = pose;
    const floor = map.ground(pose);
    if (floor == null) return;
    const eye = { x: x * 1000, y: y * 1000, z: (floor + eyeHeight) * 1000 };
    const flat = 3000 * Math.cos(pitch);
    motion.look({ eye, target: { x: eye.x - flat * Math.sin(yaw), y: eye.y + flat * Math.cos(yaw), z: eye.z + 3000 * Math.sin(pitch) } });
    if (doors?.update(pose)) viewer.renderer.shadowMap.needsUpdate = true;
  }
  function refresh() {
    if (!pose) return;
    doors?.dispose();
    doors = walkingDoors(viewer.scene, house);
    quality?.cull();
    if (lastModel !== house.raw) {
      lastModel = house.raw;
      map = houseWalkMap(house);
      path = [];
      facing = null;
      if (!map.open(pose)) notice("This spot is blocked in this design. Choose another saved view.");
    }
    show();
  }
  function tick(now: number) {
    if (!pose || !motion) return;
    meter?.tick(now);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const stick = controls?.axis();
    if (stick && (stick.x || stick.y)) {
      path = [];
      facing = null;
      pose = { ...pose, ...map.move(pose, walkStep(pose.yaw, stick, dt)) };
    } else if (path.length) {
      const next = glide(pose, path, dt * 2.25);
      const yaw = Math.atan2(pose.x - next.x, next.y - pose.y);
      pose = { ...pose, x: next.x, y: next.y, yaw: turn(pose.yaw, yaw, dt) };
    } else if (facing) {
      const yaw = turn(pose.yaw, facing.yaw, dt);
      pose = { ...pose, yaw, pitch: turn(pose.pitch, facing.pitch, dt) };
      if (Math.abs(Math.sin((yaw - facing.yaw) / 2)) < 0.002 && Math.abs(pose.pitch - facing.pitch) < 0.003) {
        pose = copyPose(facing);
        facing = null;
      }
    }
    show();
    frame = requestAnimationFrame(tick);
  }
  function route(point: XY, finish?: WalkPose) {
    if (!pose) return false;
    const next = walkRoute(map, pose, point);
    if (!next) return notice("No walkable path found. Pick a different spot.");
    path = next;
    facing = finish ?? null;
    controls?.reset();
    return true;
  }
  const views: WalkViews = {
    saved: store.saved,
    capture: () => pose && copyPose(pose),
    restore(target) {
      if (!motion || lastModel !== house.raw) {
        lastModel = house.raw;
        map = houseWalkMap(house);
      }
      if (!validPose(target) || !map.open(target)) return notice("No floor space here. Try a different spot.");
      controls?.reset();
      path = [];
      facing = null;
      if (motion) { pose = copyPose(target); show(); return true; }
      if (!viewer.camera3dState()) viewer.setMode("3d");
      motion = viewer.beginCameraMotion(undefined, stop);
      if (!motion) return notice("Finish the current edit before walking.");
      pose = copyPose(target);
      viewer.visiting(stop);
      quality = walkQuality(viewer);
      viewer.afterDraw = refresh;
      refresh();
      panel = walkPanel(host, {
        ...views, exit: stop,
        measure(report) {
          meter?.dispose();
          meter = report ? watchFrames(viewer.scene, report) : undefined;
        },
        rooms: () => house.rooms().map(r => ({ name: r.name, go: () => choose(r.id) })),
        save(name) {
          if (!pose || !map.open(pose) || !store.save(name, pose)) return notice("Couldn’t save this view. Check the spot and browser storage.");
          window.dispatchEvent(new Event("chester:standpoints"));
          panel?.notice("View saved on this device.");
          return true;
        },
        bind(surface, stick, knob) {
          controls = walkInput(surface, stick, knob, {
            exit: stop,
            tap(x, y) {
              const hit = viewer.pickSurface(x, y);
              if (hit?.elementId && house.el(hit.elementId)?.kind === "slab" && (hit.normal?.z ?? 0) > 0.8) {
                route({ x: hit.point.x / 1000, y: hit.point.y / 1000 });
              } else notice("Tap a visible floor, or use Go to.");
            },
            turn(dx, dy) {
              if (!pose) return;
              path = [];
              facing = null;
              pose = lookAround(pose, dx, dy);
            },
          });
          return () => { controls?.dispose(); controls = undefined; };
        },
      });
      last = performance.now();
      frame = requestAnimationFrame(tick);
      return true;
    },
  };
  return {
    views,
    visit(spots: { at: XY; yaw: number }[]) {
      if (lastModel !== house.raw) {
        map = houseWalkMap(house);
        lastModel = house.raw;
      }
      const spot = spots.find(s => map.open(s.at));
      if (!spot) return notice("No walkable spot found. Pick another room.");
      const target = { ...spot.at, yaw: spot.yaw * Math.PI / 180, pitch: -0.12 };
      return pose ? route(target, target) : views.restore(target);
    },
  };
}
