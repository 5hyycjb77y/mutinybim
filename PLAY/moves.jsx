// SPDX-License-Identifier: Apache-2.0
import { useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { MutinyWordmark, Button, Card, Input, Label, NativeSelect, Textarea, themeStyleSheet } from "@permitzip/bim-ui";
import { machines, run } from "./moves-model";
import { Plate } from "./plates";
import css from "./moves.css";

const presets = ["Met", "Failure", "Not proven", "Empty"];
const formatBox = box => box.map(range => "[" + range.join(", ") + "]").join(" × ");
function App() {
  const [i, setI] = useState(0);
  const [settings, setSettings] = useState(machines[0].presets[0]);
  const [record, setRecord] = useState(() => ({ settings, answer: run(0, settings) }));
  const [feedback, setFeedback] = useState("");
  const details = useRef(null);
  const machine = machines[i], a = record.answer;
  const stale = settings.some((v, k) => v !== record.settings[k]);
  function check(n, p) {
    const answer = run(n, p);
    setI(n); setSettings(p); setRecord({ settings: p, answer }); setFeedback("");
    details.current.open = false;
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(a.json);
      setFeedback("Copied checked JSON");
    } catch {
      details.current.open = true;
      const t = details.current.querySelector("textarea");
      t.focus(); t.select();
      setFeedback("JSON selected. Use Copy on your device.");
    }
  }
  const tone = stale ? "stale" : !a.ok ? "blocked" : a.verdict;
  return <>
    <style>{themeStyleSheet() + css}</style>
    <header>
      <div className="brand"><MutinyWordmark/> <span>/</span> Moves</div>
      <span className="edition">TIDEGLASS &nbsp;·&nbsp; SPATIAL MACHINES</span>
      <NativeSelect aria-label="Machine" value={i} onChange={e => {
        const n = Number(e.target.value);
        check(n, machines[n].presets[0]);
      }}>
        {machines.map((m, k) => <option value={k} key={m.id}>№ {80+k}　{m.name}</option>)}
      </NativeSelect>
    </header>
    <div className="intro"><div><p className="mono">№ {80+i} &nbsp; / &nbsp; {machine.id} &nbsp; / &nbsp; OFFLINE</p>
      <h1>{machine.name}</h1></div><p>{machine.scope}</p>
    </div>
    <div className="layout">
      <Card className="plan">
        <Plate i={i} p={settings}/>
        <div className="legend"><span>Illustration · schematic only</span><span>Independent driver ranges</span></div>
      </Card>
      <Card className="controls">
        <h2>Try a preset</h2>
        <div className="presets">{machine.presets.map((p, n) =>
          <Button key={n} aria-pressed={p.every((x,k) => settings[k] === x)} variant="outline" onClick={() => check(i,p)}>{presets[n]}</Button>)}</div>
        {machine.controls.map(([name, min, max, step, unit], k) =>
          <div className="control" key={name}>
            <Label htmlFor={"p"+k}>{name}<output>{settings[k]} {unit}</output></Label>
            <Input id={"p"+k} type="range" min={min} max={max} step={step} value={settings[k]} onChange={e => {
              const x = Number(e.target.value);
              setSettings(settings.map((v, j) => k === j ? x : v)); setFeedback("");
              details.current.open = false;
            }}/>
          </div>)}
        <Button className="check" onClick={() => check(i,settings)}>Run proof &amp; check <span>→</span></Button>
      </Card>
    </div>
    <Card className="report" aria-live="polite" data-tone={tone}>
      {stale && <strong className="warning">Stale result · settings changed. Run again to check this fixture.</strong>}
      <div className="row">
        <div><small>Solver verdict</small><strong className="verdict">{a.verdict}</strong></div>
        <div><small>Stop reason</small><strong>{a.stop}</strong></div>
        <div><small>Second reader</small><strong>{stale ? "Stale" : a.reader}</strong></div>
        <Button variant="outline" onClick={copy} disabled={stale || !a.ok}>Copy JSON</Button>
      </div>
      <div className="rule"><span>{a.reading}</span><strong>{stale ? "Stale" : !a.ok ? "Unchecked" : a.status === "not proven" ? "Not proven · value unknown" : a.status}</strong></div>
      <dl>
        <dt>Requested range</dt><dd>{a.requested}</dd>
        <dt>Verified range</dt><dd>{a.verified}</dd>
        {a.boxes.length > 0 && <><dt>Prefix boxes</dt><dd><details><summary>Show verified cells in driver order</summary>
          {a.boxes.map((b, k) => <div key={k}>{formatBox(b)}</div>)}</details></dd></>}
        {a.at && <><dt>Witnessed failure</dt><dd>{formatBox(a.at)}</dd></>}
      </dl>
      <div className="copy">{feedback}</div>
      <details ref={details}><summary>Checked JSON <span className="fingerprint">{a.digest.slice(0, 23)}…</span></summary>
        <Textarea readOnly aria-label="Exact checked JSON" value={a.json} onFocus={e => e.target.select()}/>
      </details>
    </Card>
    <footer>All fixtures are synthetic. Proofs cover only the stated rigid motions and limits. Reader acceptance confirms the evidence, including a failure or an empty prefix.</footer>
  </>;
}
createRoot(document.getElementById("root")).render(<App/>);
