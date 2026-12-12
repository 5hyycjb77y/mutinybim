import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Label, MutinyThemeProvider, NativeSelect } from "@permitzip/bim-ui";
import { panelScheme } from "./panel-scheme";
import { RoomDaylightCard } from "./room-daylight-card";
import type { RoomSunEstimate } from "./room-daylight";
import { clock, daylight, says, type SunSite } from "./sun";
import { FLOORS, WALLS } from "./finishes";
import { daysIn, positionAt, SEASONS, type SolarTime, type Tint } from "./light-time";
import { MONTHS, type Picture } from "./light-picture";
import { saveBlob } from "./store";

export interface Study extends SolarTime { tint: Tint }
export interface LightControlsSource {
  site: SunSite;
  read: () => Study;
  change: (next: Study) => void;
  subscribe: (f: () => void) => () => void;
  compact: () => boolean;
  count: () => number;
  incomplete: () => boolean;
  snapshot: () => Promise<Picture>;
  finish: (surface: "wall" | "floor", material: string) => string;
}

function PictureActions({ source }: { source: LightControlsSource }) {
  const [photo, setPhoto] = useState<Picture>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.preview); }, [photo]);
  async function prepare() {
    setBusy(true);
    setPhoto(undefined);
    setNote("");
    try {
      const next = await source.snapshot();
      if (active.current) setPhoto(next);
      else URL.revokeObjectURL(next.preview);
    } catch { setNote("Picture unavailable. Open the house view and try again."); }
    finally { setBusy(false); }
  }
  // File encoding can outlive user activation on touch devices. A separate
  // explicit tap shares exactly the frozen, captioned preview.
  async function share(picture: Picture) {
    try {
      await navigator.share({ files: [picture.file], title: "519 Chester", text: picture.caption });
      setNote("Picture shared.");
    } catch (error) {
      setNote(error instanceof Error && error.name === "AbortError" ? "Share cancelled." : "Could not share. Save the picture instead.");
    }
  }
  return <div className="sun-photo">
    <Button type="button" disabled={busy} onClick={prepare}>{busy ? "Preparing…" : photo ? "Retake picture" : "Capture this view"}</Button>
    {photo && <>
      <img src={photo.preview} alt={photo.caption} />
      <small>Captured view · {photo.caption}</small>
      {typeof navigator.share === "function" && navigator.canShare?.({ files: [photo.file] }) &&
        <Button type="button" onClick={() => share(photo)}>Share picture</Button>}
      <Button type="button" onClick={() => saveBlob(photo.file, photo.file.name)}>Save PNG</Button>
    </>}
    <span role="status">{note}</span>
  </div>;
}

export function LightControls({ source, walking = false }: { source: LightControlsSource; walking?: boolean }) {
  const now = useSyncExternalStore(source.subscribe, source.read);
  const uid = useId();
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(!walking);
  const sun = positionAt(source.site, now);
  const [rise, set] = useMemo(() => sun ? daylight(source.site, now.month, now.day) : [0, 0],
    [source.site, now.month, now.day, !!sun]);
  function change(edit: Partial<Study>) {
    const next = { ...now, ...edit };
    next.day = Math.min(next.day, daysIn(next.month));
    source.change(next);
  }
  return <div className="sun-controls" onKeyDown={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
    {walking && <Button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : "Light"}</Button>}
    {open && <Card>
      <CardHeader>
        <CardTitle>Window light</CardTitle>
        <CardDescription>Modelled · {MONTHS[now.month - 1]} {now.day} · {clock(now.hour)} solar time</CardDescription>
      </CardHeader>
      <CardContent>
        <Field>
          <Label htmlFor={uid}>Modelled time of day</Label>
          <Input id={uid} type="range" min={0} max={23.95} step={0.05} value={now.hour}
            aria-valuetext={clock(now.hour)} onChange={e => change({ hour: Number(e.currentTarget.value) })} />
          {sun ? <>
            <span>Modelled sun · {says(sun)}</span>
            <small>{rise < set && rise > 0.1 && set < 23.9
              ? `Estimated rise ${clock(rise)} · set ${clock(set)}` : "No rise and set pair for this day."}</small>
          </> : <span>Sun path not proven. Check the baked band.</span>}
        </Field>
        <div className="sun-pair">
          <Field><Label htmlFor={uid + "-month"}>Modelled month</Label>
            <NativeSelect id={uid + "-month"} value={now.month} onChange={e => change({ month: Number(e.currentTarget.value) })}>
              {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
            </NativeSelect>
          </Field>
          <Field><Label htmlFor={uid + "-day"}>Modelled day</Label>
            <NativeSelect id={uid + "-day"} value={now.day} onChange={e => change({ day: Number(e.currentTarget.value) })}>
              {Array.from({ length: daysIn(now.month) }, (_, i) => <option key={i}>{i + 1}</option>)}
            </NativeSelect>
          </Field>
        </div>
        <div className="sun-pair">{SEASONS.map(({ label, month, day, hour }) =>
          <Button type="button" key={label} aria-pressed={month === now.month && day === now.day}
            onClick={() => change({ month, day, hour })}>{label}</Button>)}</div>
        <div className="sun-pair">
          <Button type="button" onClick={() => change({ hour: 9 })}>Morning</Button>
          <Button type="button" onClick={() => change({ hour: Math.min(23.95, set + 0.25) })}>After sunset</Button>
        </div>
        <Field>
          <Label htmlFor={uid + "-tint"}>Fixture colour at dusk</Label>
          <NativeSelect id={uid + "-tint"} value={now.tint} onChange={e => change({ tint: e.currentTarget.value as Tint })}>
            <option value="warm">Warm</option><option value="cool">Cool</option>
          </NativeSelect>
          <small>Modelled fixtures · {source.count()}. Brightness and colour assumed.</small>
        </Field>
        {walking && <>
          {(["floor", "wall"] as const).map(surface => <Field key={surface}>
            <Label htmlFor={uid + surface}>Change {surface} here</Label>
            <NativeSelect id={uid + surface} value="" onChange={e => setNote(source.finish(surface, e.currentTarget.value))}>
              <option value="" disabled>Choose finish</option>
              {(surface === "floor" ? FLOORS() : WALLS()).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </NativeSelect>
          </Field>)}
          <span role="status">{note}</span>
        </>}
        <PictureActions source={source} />
        <small>{source.compact() ? "Baked ambient light. Real-time shadows off." : "Cached sun shadows."}
          {source.incomplete() ? " Window light not proven. Some geometry is missing." : " Floor patches are estimated from glazing, walls and eaves."}
          {" "}Solar time can differ from your clock. Seasonal dates are approximate.</small>
      </CardContent>
    </Card>}
  </div>;
}

let panel: Root | undefined;
export function unmountLightPanel() { panel?.unmount(); panel = undefined; }
export function mountLightPanel(host: HTMLElement, source: LightControlsSource, rows: RoomSunEstimate[]) {
  unmountLightPanel();
  const child = document.createElement("div");
  host.replaceChildren(child);
  panel = createRoot(child);
  panel.render(<MutinyThemeProvider colorScheme={panelScheme(host)} className="room-daylight">
    <LightControls source={source} /><RoomDaylightCard rows={rows} />
  </MutinyThemeProvider>);
}

export function walkLight(panel: HTMLElement, source: LightControlsSource) {
  const dock = document.createElement("div");
  dock.id = "walk-light";
  document.body.append(dock);
  const root = createRoot(dock);
  return (on: boolean) => root.render(on
    ? <MutinyThemeProvider colorScheme={panelScheme(panel)}><LightControls source={source} walking /></MutinyThemeProvider>
    : null);
}
