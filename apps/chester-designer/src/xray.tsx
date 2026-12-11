import { useId } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { kernelToScene, type ModelViewer3D } from "@permitzip/bim-viewer-3d";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, mutinyDefaultTheme, themeStyleSheet, themeToCssVars } from "@permitzip/bim-ui";
import type { ModelState } from "@permitzip/bim-kernel";
import type { CircuitMap } from "./circuits";
import type { Point } from "./house";
import { XRAY_VIEW, xrayCircuits, type CircuitColor, type XrayBasis, type XrayCircuit, type XrayPoint } from "./xray-model";

const defaultColors = themeToCssVars(mutinyDefaultTheme);
type Viewer = Pick<ModelViewer3D, "scene" | "setCategoryView">;

function circuitCss({ a, b, mix }: CircuitColor): string {
  return `color-mix(in srgb, var(${a}) ${(100 * (1 - mix)).toFixed(3)}%, var(${b}))`;
}

function sceneColor({ a, b, mix }: CircuitColor, styles: CSSStyleDeclaration): THREE.Color {
  const color = (token: string) => new THREE.Color(styles.getPropertyValue(token).trim() || defaultColors[token]!);
  // Match the legend's sRGB mixing while retaining Three's linear scene color space.
  return color(a).convertLinearToSRGB().lerp(color(b).convertLinearToSRGB(), mix).convertSRGBToLinear();
}

function markerSegments(points: XrayPoint[], panel: XrayPoint | null): number[] {
  const positions: number[] = [];
  for (const [x, y, z] of points) {
    if (panel) positions.push(...kernelToScene(...panel), ...kernelToScene(x, y, z));
    // An isolated device still has a visible schematic stem if the model has no panel.
    positions.push(...kernelToScene(x, y, z), ...kernelToScene(x, y, z + 180));
  }
  return positions;
}

function circuitLayer(rows: XrayCircuit[], panel: XrayPoint | null, styles: CSSStyleDeclaration): THREE.Group {
  const layer = new THREE.Group();
  layer.name = "chester-circuit-xray";
  for (const row of rows) {
    if (!row.observed.length && !row.assumed.length) continue;
    const color = sceneColor(row.color, styles);
    for (const basis of ["observed", "assumed"] as const satisfies readonly XrayBasis[]) {
      if (!row[basis].length) continue;
      const position = markerSegments(row[basis], panel);
      const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
      const options = { color, toneMapped: false, transparent: true, depthTest: false, depthWrite: false };
      const material = basis === "assumed" ? new THREE.LineDashedMaterial({ ...options, dashSize: 0.1, gapSize: 0.075 })
        : new THREE.LineBasicMaterial(options);
      const line = new THREE.LineSegments(geometry, material);
      if (basis === "assumed") line.computeLineDistances();
      line.renderOrder = 5;
      line.userData = { breakerId: row.id, basis };
      layer.add(line);
    }
  }
  return layer;
}

function clearLayer(layer: THREE.Group | null) {
  if (!layer) return;
  layer.removeFromParent();
  for (const obj of layer.children) {
    if (obj instanceof THREE.LineSegments) {
      obj.geometry.dispose();
      if (obj.material instanceof THREE.Material) obj.material.dispose();
    }
  }
}

type HubBasis = "model" | "diagram" | "none";
function XrayControl({ active, toggle, rows, hub }: { active: boolean; toggle: () => void; rows: XrayCircuit[]; hub: HubBasis }) {
  const legendId = useId();
  return <>
    <Button className="xray-button" variant="outline" type="button" aria-pressed={active} aria-controls={active ? legendId : undefined} onClick={toggle}>X-ray</Button>
    {active && <Card id={legendId} className="xray-legend">
      <CardHeader>
        <CardTitle>Circuit X-ray</CardTitle>
        <CardDescription>{hub === "model" ? "Schematic links to the modelled panel." : hub === "diagram"
          ? "Schematic links from a diagram point in the garage, not a panel location."
          : "Markers at placed devices; no modelled panel to link to."} Not wire routes or proof of safe isolation.</CardDescription>
      </CardHeader>
      <CardContent>
        <p>Solid = mapped by breaker observation. Dashed = assumed.</p>
        <ul aria-label="Breaker legend">{rows.map(row => <li key={row.id}>
          <svg width="32" height="16" viewBox="0 0 32 16" aria-hidden="true">
            {row.observed.length > 0 && <path d="M2 5H30" stroke={circuitCss(row.color)} strokeWidth="3" />}
            {row.assumed.length > 0 && <path d="M2 11H30" stroke={circuitCss(row.color)} strokeWidth="3" strokeDasharray="4 3" />}
          </svg>
          <span>{row.name}<small>{row.observed.length} mapped · {row.assumed.length} assumed{row.unplaced ? ` · ${row.unplaced} unplaced` : ""}</small></span>
        </li>)}</ul>
        {!rows.length && <p>No breakers in this map.</p>}
      </CardContent>
    </Card>}
  </>;
}

export function mountXray(
  host: HTMLElement, viewer: Viewer, readMap: () => CircuitMap, redraw: () => void,
  subscribe: (refresh: () => void) => () => void, onToggle?: () => void,
) {
  const doc = host.ownerDocument;
  host.dataset.mutinyScheme = "system";
  const style = doc.createElement("style");
  style.textContent = themeStyleSheet({ selector: "#chester-xray" });
  host.before(style);
  const root = createRoot(host);
  let active = false, stop: (() => void) | undefined;
  let layer: THREE.Group | null = null, rows: XrayCircuit[] = [], hub: HubBasis = "none";
  const theme = doc.defaultView?.matchMedia?.("(prefers-color-scheme: dark)");
  const paint = () => root.render(<XrayControl active={active} rows={rows} hub={hub} toggle={toggle} />);

  function toggle() {
    active = !active;
    viewer.setCategoryView(active ? XRAY_VIEW : null);
    if (active) {
      stop = subscribe(redraw);
      theme?.addEventListener("change", redraw);
    } else {
      stop?.();
      stop = undefined;
      theme?.removeEventListener("change", redraw);
      clearLayer(layer);
      layer = null;
      rows = [];
      hub = "none";
    }
    redraw();
    onToggle?.();
    paint();
  }

  paint();
  return {
    get active() { return active; },
    /** Only the on path builds Three objects or reads the map. setAuthored in redraw invalidates the frame. */
    draw(model: ModelState, garageCentre?: Point) {
      if (!active) return;
      const levels = Object.values(model.elements).filter(e => e.kind === "level");
      const ground = levels.find(l => l.elevationMm === 0) ?? levels[0];
      const panel = model.elements["part-circuits-panel"];
      const panelLevel = panel?.kind === "part" ? model.elements[panel.levelId] : undefined;
      const start: XrayPoint | null = panel?.kind === "part" && panelLevel?.kind === "level"
        ? [panel.position.x, panel.position.y, panelLevel.elevationMm + panel.offsetMm]
        : null;
      const map = readMap(), floorMm = ground?.elevationMm ?? 0;
      // The circuit map may name the garage but has no surveyed panel coordinate.
      const diagram: XrayPoint | null = !start && garageCentre && /\bgarage\b/i.test(map.panel.location)
        ? [garageCentre.x * 1000, garageCentre.y * 1000, floorMm + 1200]
        : null;
      rows = xrayCircuits(map, floorMm);
      hub = start ? "model" : diagram ? "diagram" : "none";
      clearLayer(layer);
      layer = circuitLayer(rows, start ?? diagram, doc.defaultView!.getComputedStyle(host));
      viewer.scene.add(layer);
      paint();
    },
    unmount() {
      if (active) toggle();
      root.unmount();
      style.remove();
    },
  };
}
