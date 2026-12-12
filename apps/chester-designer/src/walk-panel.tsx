import { useRef, useState, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { Button, Card, Input, Label, MutinyThemeProvider } from "@permitzip/bim-ui";
import type { WalkViews } from "./walk-views";

type Pick = { name: string; go(): boolean };
type Bind = (surface: HTMLElement, stick: HTMLElement, knob: HTMLElement) => () => void;
export type PanelActions = WalkViews & {
  bind: Bind;
  rooms(): Pick[];
  save(name: string): boolean;
  measure(report?: (text: string) => void): void;
  exit(): void;
};

export function WalkPanel({ actions, message }: { actions: PanelActions; message: string }) {
  const surface = useRef<HTMLDivElement>(null), stick = useRef<HTMLButtonElement>(null), knob = useRef<HTMLSpanElement>(null);
  const [panel, setPanel] = useState<"destinations" | "save" | null>(null);
  const [rate, setRate] = useState("");
  const [name, setName] = useState("");
  useLayoutEffect(() => actions.bind(surface.current!, stick.current!, knob.current!), [actions]);
  const views = actions.saved();
  return <>
    <div className="walk-look" ref={surface} aria-label="Drag to look or tap the floor to go there" />
    <div className="walk-menu">
      <div className="walk-row">
        <Button aria-expanded={panel === "destinations"} onClick={() => setPanel(panel === "destinations" ? null : "destinations")}>Go to</Button>
        <Button aria-expanded={panel === "save"} onClick={() => setPanel(panel === "save" ? null : "save")}>Stand here</Button>
      </div>
      {panel && <Card className="walk-tray">
        {panel === "save" ? <form onSubmit={event => {
          event.preventDefault();
          if (actions.save(name)) { setName(""); setPanel(null); }
        }}>
          <Label htmlFor="walk-name">Name this view</Label>
          <Input id="walk-name" maxLength={72} value={name} onChange={e => setName(e.target.value)} placeholder="By the kitchen sink" />
          <Button type="submit" disabled={!name.trim()}>{views.some(v => v.name.toLowerCase() === name.trim().toLowerCase()) ? "Replace view" : "Save on this device"}</Button>
        </form> : <>
          {views.length > 0 && <strong>Saved views</strong>}
          {views.map(({ name, pose }) => <Button key={name} onClick={() => { if (actions.restore(pose)) setPanel(null); }}>{name}</Button>)}
          <strong>Walk to a room</strong>
          {actions.rooms().map(({ name, go }, index) => <Button key={index} onClick={() => { if (go()) setPanel(null); }}>{name}</Button>)}
        </>}
        <Button aria-pressed={!!rate} onClick={() => {
          if (rate) { actions.measure(); setRate(""); }
          else actions.measure(setRate);
          setPanel(null);
        }}>{rate ? "Stop measuring" : "Measure frame rate"}</Button>
        <small>Assumed eye height 1.6 m. Door travel is estimated. Missing hinges use the model default. Furniture can be crossed.</small>
        <Button onClick={actions.exit}>End walk</Button>
      </Card>}
      {message && <div className="walk-notice" role="status">{message}</div>}
    </div>
    <Button ref={stick} className="walk-stick" aria-label="Drag to walk or use WASD">
      <span ref={knob} />
    </Button>
    <div className="walk-tip">{rate || <>Drag to look · Tap a floor to go<br/>WASD to move · Esc to stop</>}</div>
  </>;
}

export function walkPanel(host: HTMLElement, actions: PanelActions) {
  const root = createRoot(host);
  const render = (message: string) => root.render(<MutinyThemeProvider className="walk-controls">
    <WalkPanel actions={actions} message={message} />
  </MutinyThemeProvider>);
  render("");
  let timer = 0;
  let disposed = false;
  return {
    notice(text: string) {
      if (disposed) return;
      window.clearTimeout(timer);
      render(text);
      const pending = window.setTimeout(() => {
        if (!disposed && timer === pending) render("");
      }, 3200);
      timer = pending;
    },
    dispose() {
      disposed = true;
      window.clearTimeout(timer);
      root.unmount();
    },
  };
}
