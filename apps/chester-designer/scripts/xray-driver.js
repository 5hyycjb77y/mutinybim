// In-page driver for the 519 Chester x-ray film (loaded into the built app by xray-frames.mjs). It reads xray-scene.json
// (xray-scene.mts) and, in the app's own viewer:
//   await xr.cards()             draws the text cards as transparent 1920x1080 PNGs and posts them (cards/<id>.png)
//   await xr.exportLayers()      posts the house as four GLBs from the viewer's own scene: shell (fades to glass),
//                                interior, site, equip (glb/xray-<layer>.glb), with roofs and ceilings on
//   await xr.preview({step: 2})  steps the timeline and posts low-res JPEG frames with the cards on (preview/f0000.jpg)
// The preview is the cut for approval, not the look: glass is plain opacity, the overlays are flat glowing boxes and
// dusk is a grade on the captured frame. The Cycles package renders the same timeline (render/xray_anim.py).
(() => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let S = null;
  const scene = async () => (S ??= await (await fetch("/xray-scene.json", { cache: "no-store" })).json());
  const post = (name, url) => fetch(`/frame?name=${encodeURIComponent(name)}`, { method: "POST", body: url });
  const toUrl = buf => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(new Blob([buf])); });
  const FONT = "-apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif";

  // ---------- text cards ----------
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function drawCard(c) {
    const W = 1920, H = 1080, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
    g.textBaseline = "alphabetic";
    if (c.kind === "end") {
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "rgba(6,10,20,0.55)"); gr.addColorStop(1, "rgba(6,10,20,0.85)");
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff"; g.font = `600 84px ${FONT}`; g.textAlign = "center"; g.fillText(c.title, W / 2, H / 2 + 10);
      g.fillStyle = "rgba(255,255,255,0.72)"; g.font = `30px ${FONT}`;
      g.fillText("Circuits and ducts drawn schematically · the two findings ran in Mutiny on the twin", W / 2, H / 2 + 80);
      return cv;
    }
    const lower = c.kind === "lower";
    const x = lower ? 72 : 1040, w = lower ? 1180 : 808;
    const lines = c.lines ?? [], small = c.small ? 1 : 0;
    const titleSize = c.kind === "finding" || c.kind === "load" ? 46 : 42;
    let h = 40 + titleSize + lines.length * 44 + (small ? 52 : 0) + (c.kind === "load" ? 110 : 0) + 24;
    const y = lower ? H - 72 - h : 120;
    g.fillStyle = "rgba(8,12,24,0.72)"; rr(g, x, y, w, h, 18); g.fill();
    g.fillStyle = c.kind === "finding" ? "#ff3b3b" : c.kind === "load" ? "#ffb02e" : "#7fd3ff"; g.fillRect(x, y + 18, 8, h - 36);
    let cy = y + 30 + titleSize;
    g.fillStyle = c.kind === "finding" ? "#ff5a5a" : "#ffffff"; g.font = `600 ${titleSize}px ${FONT}`; g.fillText(c.title, x + 36, cy, w - 64);
    if (c.kind === "load") { // a bar: the estimate against the service
      cy += 30; const bx = x + 36, bw = w - 72, bh = 34, f = Math.min(1, c.amps / c.serviceA);
      g.fillStyle = "rgba(255,255,255,0.14)"; rr(g, bx, cy, bw, bh, 8); g.fill();
      g.fillStyle = "#ffb02e"; rr(g, bx, cy, bw * f, bh, 8); g.fill();
      g.fillStyle = "#111"; g.font = `600 22px ${FONT}`; g.fillText(`${Math.round(c.amps)} A`, bx + bw * f - 64, cy + 24);
      g.fillStyle = "rgba(255,255,255,0.8)"; g.textAlign = "right"; g.fillText(`${c.serviceA} A`, bx + bw, cy + bh + 30); g.textAlign = "left";
      cy += bh + 46;
    }
    g.fillStyle = "rgba(255,255,255,0.88)"; g.font = `${c.kind === "load" ? 26 : 30}px ${FONT}`;
    for (const l of lines) { cy += 44; g.fillText(l, x + 36, cy, w - 64); }
    if (small) { cy += 46; g.fillStyle = "rgba(255,255,255,0.6)"; g.font = `22px ${FONT}`; g.fillText(c.small, x + 36, cy, w - 64); }
    return cv;
  }
  const cardCanvases = {};
  async function cards() {
    const s = await scene();
    for (const c of s.cards) { const cv = drawCard(c); cardCanvases[c.id] = cv; await post(`cards/${c.id}.png`, cv.toDataURL("image/png")); }
    return s.cards.map(c => c.id);
  }

  // ---------- the viewer ----------
  function meshesByLayer(v, s) {
    const by = { shell: [], interior: [], site: [], equip: [], other: [] };
    v.scene.traverse(o => { if (o.isMesh) (by[s.layers[o.userData?.elementId]] ?? by.other).push(o); });
    return by;
  }
  async function showAll(v, h) { v.setAuthored(h.raw); v.renderDirty = true; for (let i = 0; i < 6; i++) { await wait(150); v.renderDirty = true; v.tick(); } }

  async function exportLayers() {
    const { house: h, viewer: v } = window.chester, s = await scene();
    await showAll(v, h);
    const by = meshesByLayer(v, s), all = Object.values(by).flat(), keep = new Map(all.map(o => [o, o.visible])), report = {};
    for (const layer of ["shell", "interior", "site", "equip"]) {
      for (const o of all) o.visible = false;
      for (const o of by[layer]) o.visible = keep.get(o);
      const buf = await v.exportGlb();
      await post(`glb/xray-${layer}.glb`, await toUrl(buf));
      report[layer] = [by[layer].length, buf.byteLength];
    }
    for (const [o, vis] of keep) o.visible = vis;
    report.otherMeshes = by.other.length; // viewer helpers (shadow catcher, gizmo): left out of every GLB
    return report;
  }

  // ---------- overlays: flat glowing boxes along the scene's orthogonal polylines ----------
  function kit(v) {
    let proto = null, std = null;
    v.scene.traverse(o => {
      if (!proto && o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position && !o.geometry.attributes.position.isInterleavedBufferAttribute) proto = o;
      const m = o.isMesh && (Array.isArray(o.material) ? o.material[0] : o.material);
      if (!std && m && (m.type === "MeshStandardMaterial" || m.type === "MeshPhysicalMaterial")) std = m;
    });
    const Mesh = proto.constructor, BG = proto.geometry.constructor, BA = proto.geometry.attributes.position.constructor;
    const cube = new BG();
    const P = [0,0,0, 1,0,0, 1,1,0, 0,1,0, 0,0,1, 1,0,1, 1,1,1, 0,1,1];
    cube.setAttribute("position", new BA(new Float32Array(P), 3));
    cube.setIndex([0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7]);
    cube.computeVertexNormals();
    const glow = (hex, opacity = 1) => {
      const m = std.clone();
      for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "alphaMap", "bumpMap", "clearcoatMap", "sheenColorMap", "transmissionMap", "specularColorMap"]) if (k in m) m[k] = null;
      if ("transmission" in m) m.transmission = 0;
      m.color.set(0x000000); m.emissive.set(hex); m.emissiveIntensity = 1.6; m.toneMapped = false;
      m.transparent = true; m.opacity = opacity; m.depthWrite = false; m.needsUpdate = true;
      return m;
    };
    const box = mat => { const o = new Mesh(cube, mat); o.frustumCulled = false; o.renderOrder = 10; o.userData.xray = true; v.scene.add(o); return o; };
    // model metres (x, y, z) → viewer (x, z, -y): place a unit cube by its model-space min/max
    const put = (o, a, b) => { o.position.set(Math.min(a[0], b[0]), Math.min(a[2], b[2]), -Math.max(a[1], b[1])); o.scale.set(Math.max(1e-4, Math.abs(b[0] - a[0])), Math.max(1e-4, Math.abs(b[2] - a[2])), Math.max(1e-4, Math.abs(b[1] - a[1]))); };
    return { glow, box, put };
  }
  function polyline(K, pts, w, mat) {
    const segs = []; let L = 0;
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); segs.push({ a, b, len, s0: L, o: K.box(mat) }); L += len; }
    const reveal = f => {
      const at = f * L;
      for (const s of segs) {
        const r = s.len ? Math.max(0, Math.min(1, (at - s.s0) / s.len)) : (at >= s.s0 ? 1 : 0);
        s.o.visible = r > 0;
        if (!r) continue;
        const e = s.a.map((x, j) => x + (s.b[j] - x) * r);
        K.put(s.o, s.a.map((x, j) => Math.min(x, e[j]) - w / 2), s.a.map((x, j) => Math.max(x, e[j]) + w / 2));
      }
    };
    return { reveal, segs };
  }
  const cubeAt = (K, mat, c, size) => { const o = K.box(mat); K.put(o, c.map((x, j) => x - size[j] / 2), c.map((x, j) => x + size[j] / 2)); return o; };

  async function build(v, h) {
    const s = await scene();
    await showAll(v, h);
    const K = kit(v), by = meshesByLayer(v, s);
    // shell: own materials, so the glass fade touches nothing else
    const shell = [];
    for (const o of by.shell) { const ms = (Array.isArray(o.material) ? o.material : [o.material]).map(m => { const c = m.clone(); c.userData.op = m.opacity ?? 1; return c; }); o.material = Array.isArray(o.material) ? ms : ms[0]; shell.push(...ms); }
    const interior = [];
    for (const o of by.interior) { const ms = (Array.isArray(o.material) ? o.material : [o.material]).map(m => { const c = m.clone(); c.userData.op = m.opacity ?? 1; return c; }); o.material = Array.isArray(o.material) ? ms : ms[0]; interior.push(...ms); }
    const circ = s.circuits.map(c => {
      const mat = K.glow(c.color);
      return { mat, runs: c.runs.map(r => polyline(K, r, 0.06, mat)), dev: c.devices.map(d => cubeAt(K, mat, d.at, [0.16, 0.16, 0.16])) };
    });
    const offMat = K.glow("#667080", 0.8);
    const off = s.off.map(d => cubeAt(K, offMat, d.at, [0.14, 0.14, 0.14]));
    const panelMat = K.glow("#ffffff");
    const panel = cubeAt(K, panelMat, s.panel.at, s.panel.size);
    const sup = K.glow("#ff9f5a"), ret = K.glow("#5ad1ff"), cu = K.glow("#d8894a"), ahuMat = K.glow("#ffd9b0");
    const hv = s.hvac;
    const lineset = hv.lineset.map(r => polyline(K, r, 0.045, cu));
    const ahus = hv.ahus.map(a => cubeAt(K, ahuMat, a.at, a.size));
    const supplies = hv.supplies.map(d => ({ ahu: d.ahu, p: polyline(K, d.run, 0.13, sup), reg: cubeAt(K, sup, d.run.at(-1), [0.3, 0.15, 0.04]) }));
    const returns = hv.returns.map(d => ({ p: polyline(K, d.run, 0.24, ret), reg: cubeAt(K, ret, d.run.at(-1), [0.5, 0.3, 0.04]) }));
    const zf = s.findings.hp, zoneMat = K.glow("#ff2a2a", 0.3), ovMat = K.glow("#ff2a2a", 0.85);
    const zone = cubeAt(K, zoneMat, zf.zone.min.map((x, j) => (x + zf.zone.max[j]) / 2), zf.zone.max.map((x, j) => x - zf.zone.min[j]));
    const ov = cubeAt(K, ovMat, zf.overlap.min.map((x, j) => (x + zf.overlap.max[j]) / 2), zf.overlap.max.map((x, j) => x - zf.overlap.min[j] + 0.01));
    return { s, shell, interior, circ, off, offMat, panel, panelMat, lineset, ahus, ahuMat, supplies, returns, sup, ret, cu, zone, zoneMat, ov, ovMat };
  }

  function apply(v, B, f) {
    const g = f.glass;
    for (const m of B.shell) { m.transparent = g > 0.001 || m.userData.op < 1; m.opacity = m.userData.op * (1 - 0.9 * g); m.depthWrite = g < 0.05; m.needsUpdate = true; }
    for (const m of B.interior) { m.transparent = g > 0.001 || m.userData.op < 1; m.opacity = m.userData.op * (1 - 0.45 * g); m.needsUpdate = true; }
    B.circ.forEach((c, k) => {
      const r = f.circ[k]; c.mat.opacity = f.circDim; c.mat.emissiveIntensity = 1.2 + 1.2 * Math.max(0, 1 - Math.abs(r - 0.9) * 4);
      for (const run of c.runs) run.reveal(f.circDim > 0.01 ? r : 0);
      for (const d of c.dev) d.visible = r > 0.98 && f.circDim > 0.01;
    });
    for (const o of B.off) o.visible = f.circ[0] > 0 && f.circDim > 0.01; B.offMat.opacity = 0.8 * f.circDim;
    B.panel.visible = f.panel > 0.01; B.panelMat.opacity = f.panel; B.panelMat.emissiveIntensity = 1.4 + 2.5 * f.panelPulse;
    const d = f.duct, dd = f.ductDim;
    for (const p of B.lineset) p.reveal(dd > 0.01 ? d.lineset : 0);
    for (const a of B.ahus) a.visible = d.ahu > 0.01 && dd > 0.01; B.ahuMat.opacity = d.ahu * dd;
    for (const sp of B.supplies) { const r = d[sp.ahu]; sp.p.reveal(dd > 0.01 ? r : 0); sp.reg.visible = r > 0.98 && dd > 0.01; }
    for (const rt of B.returns) { rt.p.reveal(dd > 0.01 ? d.ret : 0); rt.reg.visible = d.ret > 0.98 && dd > 0.01; }
    B.sup.opacity = 0.9 * dd; B.ret.opacity = 0.9 * dd; B.cu.opacity = dd;
    B.zone.visible = B.ov.visible = f.zone > 0.01; B.zoneMat.opacity = 0.3 * f.zone; B.ovMat.opacity = f.zone * (0.6 + 0.4 * f.zonePulse);
  }

  function aim(v, cam, H, cropH) {
    const V = v.perspective.position.constructor;
    // The canvas is taller than 16:9; the frame is its centre crop, so widen the fov to keep the cropped frame's
    // vertical field equal to the scene's (Blender's camera uses the same vertical fov, sensor fit vertical).
    const t = Math.tan(cam.fov * Math.PI / 360) * (H / cropH);
    v.perspective.fov = Math.atan(t) * 360 / Math.PI; v.perspective.updateProjectionMatrix();
    v.lookFrom(new V(cam.eye[0], cam.eye[2], -cam.eye[1]), new V(cam.target[0], cam.target[2], -cam.target[1]), false);
  }

  async function preview(opts = {}) {
    const { house: h, viewer: v } = window.chester;
    const B = await build(v, h), s = B.s;
    if (!Object.keys(cardCanvases).length) for (const c of s.cards) cardCanvases[c.id] = drawCard(c);
    const step = opts.step ?? 2, W = opts.w ?? 960, Hh = Math.round(W * 9 / 16);
    const out = document.createElement("canvas"); out.width = W; out.height = Hh; const g = out.getContext("2d");
    const dom = v.renderer.domElement;
    const preset0 = v.getLightingPreset?.();
    let n = 0, mood = null;
    const list = opts.only ?? s.timeline.filter(f => f.i % step === 0).map(f => f.i);
    for (const i of list) {
      const f = s.timeline[i];
      const cropH = Math.min(dom.height, dom.width * 9 / 16);
      const want = f.glass > 0.35 ? "night" : "evening"; // the viewer's own moods: evening for the outside, night under the glass
      if (want !== mood) { try { v.setLightingPreset(want); mood = want; for (let k = 0; k < 3; k++) { await wait(80); v.renderDirty = true; v.tick(); } } catch { mood = want; } }
      apply(v, B, f); aim(v, f.cam, dom.height, cropH);
      v.renderDirty = true; v.tick(); await wait(opts.settle ?? 60); aim(v, f.cam, dom.height, cropH); v.renderDirty = true; v.tick();
      g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
      g.drawImage(dom, 0, (dom.height - cropH) / 2, dom.width, cropH, 0, 0, W, Hh);
      // dusk grade: cool the frame, warm the horizon (the overlays are drawn unlit, so they keep their colour)
      g.globalCompositeOperation = "multiply";
      const gr = g.createLinearGradient(0, 0, 0, Hh); gr.addColorStop(0, "#5a6ea8"); gr.addColorStop(0.65, "#9aa0c0"); gr.addColorStop(1, "#d8a888");
      g.globalAlpha = 0.6 * (1 - 0.7 * f.glass); g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
      g.globalCompositeOperation = "source-over";
      for (const [id, a] of Object.entries(f.cards)) if (a > 0.001) { g.globalAlpha = a; g.drawImage(cardCanvases[id], 0, 0, W, Hh); }
      g.globalAlpha = 1;
      g.fillStyle = "rgba(255,255,255,0.55)"; g.font = `13px ${FONT}`; g.fillText(`preview · frame ${i} / ${s.frames} · 24 fps cut`, 10, Hh - 10);
      await post(`preview/f${String(i).padStart(4, "0")}.jpg`, out.toDataURL("image/jpeg", 0.88));
      n++;
    }
    if (preset0) try { v.setLightingPreset(preset0); } catch { /* keep */ }
    return n;
  }
  window.xr = { cards, exportLayers, preview, scene };
})();
