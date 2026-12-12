// In-page driver for the bookcase animations (loaded by bookcases-frames.mjs into the built app). For one option and
// one view it steps the leaves through the timeline in bookcases-travel.json with the kernel (house.run: move_elements /
// rotate_elements on the baked option model), redraws the viewer, and posts each frame with a caption, and a red frame
// and marker on the frames where Mutiny's Moves check found a contact.
//   await bc.run("1", "inside")   or   await bc.run("1", "plan")
(() => {
  const LIV = "door-cde882c8f00ba018"; // Mutiny draws a door leaf in every door opening; this one is a cased opening
  const TITLES = {
    "1": "Option 1 (Mike's) · biparting 12 in bookcase leaves on wheels, top track for tip only",
    A: "Option A · biparting shallow 8½ in leaves",
    B: "Option B · two hidden-pivot bookcase doors",
    C: "Option C · fixed built-ins + light panels sliding on the hall side",
    A2: "Option A v2 · maxed-out shallow leaves on the taped walls · TV dead centre",
    V3A: "Option A v3a · 56½ in opening · unequal biparting, both park clear · TV dead centre",
    V3B: "Option A v3b · 56½ in opening · one push: a 58 in TV leaf closes it · TV dead centre",
  };
  // Cameras per option: [eye, target] in model mm (x, y, z). Proof v2 re-centres the opening, so its cameras follow.
  const CAMS = {
    inside: { _: [[12900, 10150, 1600], [8290, 9230, 1150]], A2: [[12900, 9650, 1600], [8290, 8803, 1150]], V3A: [[12900, 9650, 1600], [8290, 8803, 1150]], V3B: [[12900, 9650, 1600], [8290, 8803, 1150]] },
    plan: { _: [[8450, 9300, 9500], [8450, 9327, 0]], A2: [[8500, 8790, 12500], [8500, 8803, 0]], V3A: [[8500, 8790, 12500], [8500, 8803, 0]], V3B: [[8500, 8790, 12500], [8500, 8803, 0]] },
  };
  const NAMES = { "BC-V3A-BOOK": "the book leaf", "BC-V3A-TV": "the TV leaf", "BC-V3B-BOOK": "the parked book leaf", "BC-V3B-TV": "the parked TV leaf", "BC-A2-BOOK": "the parked book leaf", "BC-A2-TV": "the parked TV leaf", "BC-PLUG": "the plug in the low receptacle", "BC-B-BACK": "the other pivot leaf", "BC-B-FRONT": "the other pivot leaf" };
  const wait = ms => new Promise(r => setTimeout(r, ms));

  async function run(key, view, opts = {}) {
    const { house: h, viewer: v } = window.chester;
    const travel = await (await fetch("/travel.json", { cache: "no-store" })).json();
    const tl = travel.frames.find(f => f.key === key), res = travel.options.find(o => o.key === key);
    const base = h.raw, V = v.perspective.position.constructor;
    const S = (x, y, z) => new V(x / 1000, z / 1000, -y / 1000);
    const strip = s => ({ ...s, elements: Object.fromEntries(Object.entries(s.elements).filter(([, e]) => !["architecture.roof", "roof", "ceiling"].includes(e.kind))) });
    const hideIds = new Set([LIV, ...(view === "plan" ? Object.keys(base.elements).filter(id => /^part-bc-.*-track$/.test(id)) : [])]);
    const W = 1280, H = 960, out = document.createElement("canvas"); out.width = W; out.height = H; const g = out.getContext("2d");
    const statics = (res.static ?? []).filter(s => s.state === "blocked").flatMap(s => s.contacts.map(c => ({ leaf: s.mark, obstacle: c.obstacle, obstacleId: c.obstacleId, fixed: true })));
    // Camera: inside = standing in the living room looking at the opening; plan = straight down with a high cut.
    // Aimed again on every frame: the app's own opening fly-in can still be running and would carry the camera off.
    const aim = () => {
      v.perspective.fov = view === "plan" ? 30 : 58; v.perspective.updateProjectionMatrix();
      const [eye, at] = CAMS[view][key] ?? CAMS[view]._;
      v.controls.setFocalOffset?.(0, 0, 0, false); // a pinned orbit point leaves a focal offset that would aim this at the sky (DESIGNER-ASKS P3-07)
      v.lookFrom(S(...eye), S(...at), false);
    };
    aim();
    for (let i = 0; i < 4; i++) { await wait(100); v.renderDirty = true; v.tick(); } // ticks by hand: a hidden pane gets no animation frames
    let n = 0;
    const frames = opts.only ? tl.frames.filter(f => opts.only.includes(f.i)) : tl.frames;
    for (const f of frames) {
      const cmds = f.moves.flatMap(m => m.turn !== undefined ? (m.turn ? [{ type: "rotate_elements", ids: [m.partId], angleDeg: m.turn }] : [])
        : (m.dx || m.dy ? [{ type: "move_elements", ids: [m.partId], delta: { x: m.dx, y: m.dy } }] : []));
      const r = h.run(cmds, base);
      if (r.error) throw new Error(`frame ${f.i}: ${r.error}`);
      v.setAuthored(strip(r.state)); aim();
      v.scene.traverse(o => { if (o.isMesh && hideIds.has(o.userData?.elementId)) o.visible = false; });
      v.renderDirty = true;
      v.tick(); await wait(opts.settle ?? 200); aim(); v.renderDirty = true; v.tick();
      g.drawImage(v.renderer.domElement, 0, 0, W, H); // same task as the render: the drawing buffer is still there
      const contacts = [...f.contacts, ...statics];
      caption(g, W, H, key, view, f, contacts, r.state);
      if (contacts.length) mark(g, W, H, contacts, r.state, v, S);
      const url = out.toDataURL("image/jpeg", 0.92);
      await fetch(`/frame?name=${encodeURIComponent(`${key}-${view}/f${String(f.i).padStart(3, "0")}.jpg`)}`, { method: "POST", body: url });
      n++;
    }
    return n;
  }

  function caption(g, W, H, key, view, f, contacts) {
    g.fillStyle = "rgba(20,20,20,0.72)"; g.fillRect(0, 0, W, 64); g.fillRect(0, H - 52, W, 52);
    g.fillStyle = "#fff"; g.font = "600 24px -apple-system, Helvetica, Arial"; g.fillText("519 Chester · living room · " + TITLES[key], 18, 28);
    g.font = "18px -apple-system, Helvetica, Arial";
    const swing = key === "B", pct = Math.round(f.s * 100);
    const what = swing ? (pct === 0 ? "closed" : pct === 100 ? "open 90°" : `${Math.round(f.s * 90)}° open`) : (pct === 0 ? "open (leaves parked)" : pct === 100 ? "closed" : `${pct} % closed`);
    g.fillText(`${view === "plan" ? "Plan, from above" : "From the living room"} · ${what} · design riff, not engineered`, 18, 54);
    g.fillStyle = contacts.length ? "#ff6b6b" : "#9be59b";
    const msg = contacts.length ? `CONTACT (Mutiny Moves): ${[...new Set(contacts.map(c => `${c.fixed ? "fixed unit" : "leaf"} vs ${NAMES[c.obstacle] ?? c.obstacle}`))].join("; ")}` : (swing ? "Mutiny sampled swing check: clear at this pose (or not provable in the opening)" : "Mutiny Moves check: clear");
    g.font = "600 20px -apple-system, Helvetica, Arial"; g.fillText(msg, 18, H - 18);
  }

  function mark(g, W, H, contacts, state, v, S) {
    g.strokeStyle = "rgba(230,30,30,0.95)"; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
    const cam = v.camera();
    for (const c of contacts) {
      const e = state.elements[c.obstacleId]; if (!e?.position) continue;
      const t = state.elements[e.typeId], z = t?.definition?.geometry?.[0]?.center?.[2] ?? 400;
      const p = c.obstacleId.startsWith("part-bc-b-") ? S(8400, 9327, 1000) : S(e.position.x, e.position.y, z);
      p.project(cam); const x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * H;
      g.lineWidth = 5; g.beginPath(); g.arc(x, y, 34, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(x + 24, y - 24); g.lineTo(x + 80, y - 80); g.stroke();
      g.fillStyle = "rgba(230,30,30,0.95)"; g.font = "600 20px -apple-system, Helvetica, Arial";
      g.fillText(NAMES[c.obstacle] ?? c.obstacle, Math.min(x + 84, W - 330), Math.max(y - 84, 90));
    }
  }
  // The GPU package: the room without the moving leaves, then each leaf alone, as GLBs from the viewer's own scene
  // (glTF Y-up; Blender lands it in model metres, X east, Y north, Z up). Hidden meshes are left out of the export.
  async function exportGlbs(key, leafIds) {
    const { house: h, viewer: v } = window.chester;
    const strip = s => ({ ...s, elements: Object.fromEntries(Object.entries(s.elements).filter(([, e]) => !["architecture.roof", "roof", "ceiling"].includes(e.kind))) });
    v.setAuthored(strip(h.raw)); v.renderDirty = true; v.tick(); await wait(300);
    const meshes = id => { const out = []; v.scene.traverse(o => { if (o.isMesh && o.userData?.elementId === id) out.push(o); }); return out; };
    const all = []; v.scene.traverse(o => { if (o.isMesh) all.push(o); });
    const keep = new Map(all.map(o => [o, o.visible]));
    const post = async name => {
      const buf = await v.exportGlb();
      const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(new Blob([buf])); });
      await fetch(`/frame?name=${encodeURIComponent("gpu/" + name)}`, { method: "POST", body: url }); return buf.byteLength;
    };
    const report = {};
    for (const o of meshes(LIV)) o.visible = false;
    for (const id of leafIds) for (const o of meshes(id)) o.visible = false;
    report.room = await post(`room-${key}.glb`);
    for (const [i, id] of leafIds.entries()) {
      for (const o of all) o.visible = false;
      const ms = meshes(id); for (const o of ms) o.visible = true;
      report[id] = [ms.length, await post(`leaf-${key}-${i}.glb`)];
    }
    for (const [o, vis] of keep) o.visible = vis;
    return report;
  }
  window.bc = { run, exportGlbs };
})();
