"use strict";

const viewport = document.querySelector("#viewport");
const notice = document.querySelector("#notice");

function initialize(three, entries) {
  const scene = new three.Scene();
  const colors = getComputedStyle(document.documentElement);
  const color = name => colors.getPropertyValue(`--${name}`).trim();
  scene.background = new three.Color(color("canvas"));

  const renderer = new three.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Station 9 interactive 3D model");
  canvas.setAttribute("aria-describedby", "orbit-help");
  viewport.append(canvas);

  const camera = new three.PerspectiveCamera(40, 1, 0.05, 500);
  scene.add(new three.HemisphereLight(0xffffff, 0x72847c, 2.0));
  const sunlight = new three.DirectionalLight(0xfff8ed, 2.0);
  sunlight.position.set(-12, 26, 17);
  scene.add(sunlight);

  const labels = { wall: "Wall", door: "Door", mep: "MEP", space: "Space" };
  const materials = {
    wall: new three.MeshStandardMaterial({ color: color("wall"), roughness: 0.9 }),
    door: new three.MeshStandardMaterial({ color: 0xe5a246, roughness: 0.8 }),
    mep: new three.MeshStandardMaterial({ color: color("mep"), roughness: 0.8 }),
    space: new three.MeshStandardMaterial({
      color: color("space"), roughness: 0.9, side: three.DoubleSide,
      transparent: true, opacity: 0.66, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }),
  };
  const lineMaterials = {
    wall: new three.LineBasicMaterial({ color: 0x586b65, transparent: true, opacity: 0.48 }),
    door: new three.LineBasicMaterial({ color: 0x874c16 }),
    space: new three.LineBasicMaterial({ color: color("space"), transparent: true, opacity: 0.9 }),
  };
  const selectedMaterial = new three.MeshStandardMaterial({ color: 0xffc64d, roughness: 0.72, side: three.DoubleSide });
  const selectedEdges = new three.LineBasicMaterial({ color: 0xfde6a1 });
  const layers = new Map();
  const bays = document.querySelector(".bays");
  const bayButtons = new Map();
  const pickables = [];
  let selected = null;

  for (const kind of Object.keys(labels)) {
    const group = new three.Group();
    scene.add(group);
    layers.set(kind, group);
  }

  function addMesh(group, entry, geometry) {
    const mesh = new three.Mesh(geometry, materials[entry.kind]);
    if (lineMaterials[entry.kind]) {
      const edges = new three.LineSegments(new three.EdgesGeometry(geometry), lineMaterials[entry.kind]);
      mesh.add(edges);
    }
    mesh.userData = { entry, group };
    group.add(mesh);
    pickables.push(mesh);
    return mesh;
  }

  const bayEntries = [];
  for (const entry of entries) {
    const group = new three.Group();
    layers.get(entry.kind).add(group);
    if (entry.boxes) {
      for (const [x, y, z, width, height, depth, yaw] of entry.boxes) {
        const mesh = addMesh(group, entry, new three.BoxGeometry(width, height, depth));
        mesh.position.set(x, y, z);
        mesh.rotation.y = yaw;
      }
    } else if (entry.outline) {
      const shape = new three.Shape(entry.outline.map(([x, z]) => new three.Vector2(x, -z)));
      const floor = addMesh(group, entry, new three.ShapeGeometry(shape));
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = entry.floor + 0.013;
    } else if (entry.path) {
      const [start, end] = entry.path.map(point => new three.Vector3(...point));
      const delta = end.clone().sub(start);
      const mesh = addMesh(group, entry, new three.BoxGeometry(0.19, delta.length(), 0.19));
      mesh.position.copy(start).addScaledVector(delta, 0.5);
      mesh.quaternion.setFromUnitVectors(new three.Vector3(0, 1, 0), delta.normalize());
    }
    if (entry.bay) bayEntries.push({ entry, group });
  }

  function highlight(target, active) {
    for (const mesh of target.group.children) {
      mesh.material = active ? selectedMaterial : materials[target.entry.kind];
      for (const edges of mesh.children) {
        edges.material = active ? selectedEdges : lineMaterials[target.entry.kind];
      }
    }
  }

  function select(target) {
    if (selected) {
      highlight(selected, false);
      bayButtons.get(selected.entry.bay)?.setAttribute("aria-pressed", "false");
    }
    selected = target;
    document.querySelector("#details").hidden = !target;
    document.querySelector("#selection-hint").hidden = Boolean(target);
    if (target) {
      highlight(target, true);
      const { id, kind, tag, bay } = target.entry;
      document.querySelector("#element-id").textContent = id;
      document.querySelector("#element-kind").textContent = labels[kind];
      document.querySelector("#element-tag").textContent = tag;
      bayButtons.get(bay)?.setAttribute("aria-pressed", "true");
    }
    draw();
  }

  for (const target of bayEntries.sort((a, b) => a.entry.bay.localeCompare(b.entry.bay))) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = target.entry.bay;
    button.setAttribute("aria-label", `Bay door ${target.entry.bay}`);
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => select(target));
    bays.append(button);
    bayButtons.set(target.entry.bay, button);
  }

  const bounds = new three.Box3().setFromObject(scene);
  const center = bounds.getCenter(new three.Vector3());
  const radius = bounds.getSize(new three.Vector3()).length() / 2;
  const gridSize = Math.ceil(radius * 3 / 5) * 5;
  const grid = new three.GridHelper(gridSize, gridSize / 2.5, color("grid"), color("grid"));
  grid.position.set(center.x, bounds.min.y - 0.045, center.z);
  scene.add(grid);

  const orbit = new three.Spherical();
  let zoomScale = 1;
  let frame = 0;
  function draw() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const verticalHalfFov = three.MathUtils.degToRad(camera.fov / 2);
      const horizontalHalfFov = Math.atan(Math.tan(verticalHalfFov) * camera.aspect);
      orbit.radius = zoomScale * radius / Math.sin(Math.min(verticalHalfFov, horizontalHalfFov));
      camera.position.setFromSpherical(orbit).add(center);
      camera.lookAt(center);
      renderer.render(scene, camera);
    });
  }

  function resetView() {
    orbit.theta = -0.49;
    orbit.phi = 1.085;
    zoomScale = 0.92;
    draw();
  }

  function rotate(x, y) {
    orbit.theta -= x;
    orbit.phi = three.MathUtils.clamp(orbit.phi - y, 0.12, 1.54);
    draw();
  }

  function zoom(factor) {
    zoomScale = three.MathUtils.clamp(zoomScale * factor, 0.3, 2.5);
    draw();
  }

  for (const checkbox of document.querySelectorAll(".layer-list input")) {
    const kind = checkbox.value;
    const group = layers.get(kind);
    document.querySelector(`[data-count="${kind}"]`).textContent = group.children.length;
    checkbox.disabled = false;
    checkbox.addEventListener("change", () => {
      group.visible = checkbox.checked;
      if (!group.visible && selected?.entry.kind === kind) select(null);
      if (kind === "door") {
        for (const button of bayButtons.values()) button.disabled = !group.visible;
      }
      draw();
    });
  }

  const pointer = new three.Vector2();
  const raycaster = new three.Raycaster();
  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      (event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2,
    );
    raycaster.setFromCamera(pointer, camera);
    const visible = pickables.filter(mesh => layers.get(mesh.userData.entry.kind).visible);
    const [hit] = raycaster.intersectObjects(visible, false);
    select(hit?.object.userData ?? null);
  }

  let drag = null;
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 || drag) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
  });
  canvas.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.distance += Math.hypot(dx, dy);
    if (drag.distance > 4) rotate(dx * 0.007, dy * 0.007);
  });
  canvas.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    if (drag.distance <= 4) pick(event);
    drag = null;
  });
  canvas.addEventListener("lostpointercapture", () => { drag = null; });
  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    zoom(Math.exp(Math.sign(event.deltaY) * 0.12));
  }, { passive: false });

  const keys = {
    ArrowLeft: () => rotate(-0.15, 0), ArrowRight: () => rotate(0.15, 0),
    ArrowUp: () => rotate(0, -0.13), ArrowDown: () => rotate(0, 0.13),
    "+": () => zoom(0.86), "=": () => zoom(0.86), "-": () => zoom(1.16),
    Home: resetView, Escape: () => select(null),
  };
  canvas.addEventListener("keydown", event => {
    const action = Object.hasOwn(keys, event.key) && keys[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  });
  for (const [id, action] of [
    ["zoom-out", () => zoom(1.16)], ["zoom-in", () => zoom(0.86)], ["reset-view", resetView],
  ]) {
    const button = document.getElementById(id);
    button.disabled = false;
    button.addEventListener("click", action);
  }

  new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = viewport;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    draw();
  }).observe(viewport);
  resetView();
  notice.hidden = true;
}

if (!window.THREE) {
  notice.textContent = "Three.js could not load. Check your connection to the script CDN and reload.";
} else if (!window.station9Mesh?.length) {
  notice.textContent = "The model data could not load. Keep mesh.js beside index.html and reload.";
} else {
  try {
    initialize(window.THREE, window.station9Mesh);
  } catch (error) {
    console.error(error);
    notice.textContent = "The 3D view could not start. Open the page in a browser with WebGL enabled.";
  }
}
