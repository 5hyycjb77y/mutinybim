// SPDX-License-Identifier: Apache-2.0
// Schematic elevations for orientation only. Never used for the interval proof.
import { tierPoseAt } from "../packages/bim-lint/src/geometry/tier-pave";
import { tierFixture } from "../packages/bim-lint/src/geometry/tier-pave-templates";

const ink = "var(--mutiny-text)", paper = "var(--mutiny-field)", grid = "var(--mutiny-border)";
const lime = "var(--mutiny-accent)", brass = "var(--mutiny-viewer-provisional)", blue = "var(--mutiny-viewer-axis-z)";
const rad = Math.PI / 180;
function Pin({ x, y, r = 8 }) {
  return <g><circle cx={x} cy={y} r={r} fill={paper} stroke={ink} strokeWidth="2"/><circle cx={x} cy={y} r={r * 0.45} fill={ink}/></g>;
}
function Bar({ a, b, w = 18, color = lime }) {
  return <g strokeLinecap="round">
    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={ink} strokeWidth={w + 4}/>
    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={color} strokeWidth={w}/>
  </g>;
}
function Level({ y, label, x = 222, end = 603 }) {
  return <g stroke={blue}><path d={`M ${x} ${y} H ${end}`} strokeDasharray="5 5"/>
    <path d={`M ${end} ${y} l 8 -5 v 10 z`} fill={blue}/><text x={end - 2} y={y - 9} textAnchor="end" className="mark">{label}</text></g>;
}
function Crane({ p: [roof, payout, slew] }) {
  const top = 312 - 29 * roof, load = 312 - 29 * (8 - payout / 2);
  const arc = slew * rad;
  return <g>
    <path d={`M235 312 V${top} H555 V312Z`} fill="url(#hatch)" stroke={grid}/>
    <path d={`M235 312 V${top} H555 V312`} fill="none" stroke={blue} strokeWidth="2"/>
    <g stroke={ink} strokeWidth="2" strokeLinejoin="round">
      <path d="M104 311L123 82H141L160 311Z" fill={paper}/>
      {Array.from({ length: 9 }, (_, i) => {
        const x = 123 - 2.1 * i, y = 82 + i * 25.4;
        return <path key={i} d={`M${x} ${y} L${264 - x + 2} ${y + 25.4} H${x - 2} L${264 - x} ${y}Z`} fill="none" strokeWidth="1.4"/>;
      })}
      <path d="M49 68L132 19L353 68M132 19L520 68M121 68L132 19L143 68" fill="none"/>
      <path d="M31 66H555V82H31Z" fill={brass}/>
      {Array.from({ length: 23 }, (_, i) => <path key={i} d={`M${32 + i * 22.6} 81l11.3 -14 11.3 14`} fill="none" strokeWidth="1.4"/>)}
      <path d="M41 82H86V107H41Z M80 311V297H184V311Z" fill={ink}/>
      <path d="M106 82H179L186 117H106Z" fill={brass}/>
      <path d="M151 88H174L178 105H151Z" fill={paper}/>
      <path d="M267 84H494" strokeDasharray="4 4"/>
      <rect x="397" y="78" width="48" height="14" fill={lime}/>
      <path d={`M410 92V${load - 16} Q421 ${load - 10} 432 ${load - 16}V92`} fill="none"/>
      <rect x="403" y={load - 9} width="36" height="18" fill={lime}/>
      <path d={`M408 ${load - 9}L421 ${load - 19}L434 ${load - 9}`} fill="none"/>
    </g>
    <Pin x={406} y={84} r={5}/><Pin x={436} y={84} r={5}/>
    <Level y={top} label={roof.toFixed(1) + " m"} x={224}/>
    <text x="379" y="110" textAnchor="end">TROLLEY</text>
    <path d="M384 106L400 88" fill="none" stroke={ink}/>
    <path d={`M447 ${load} h20 l14 -15 h52`} stroke={ink} fill="none"/>
    <text x="485" y={load - 21}>LOAD</text>
    <g transform="translate(310 248)">
      <circle r="42" stroke={grid} fill={paper}/><circle r="3" fill={ink}/>
      <path d={`M0 0L${39 * Math.cos(arc)} ${-39 * Math.sin(arc)} A39 39 0 0 1 ${39 * Math.cos(arc)} ${39 * Math.sin(arc)}Z`} fill={lime} stroke={ink}/>
      <text y="11" x="-31">{slew * 2}°</text>
    </g>
    <text x="233" y="335">ROOF</text><text x="31" y="335">M100</text>
  </g>;
}
function Lift({ p: [ceiling, start, end] }) {
  const theta = (start + end) * rad / 2, h = 228 * Math.sin(theta), r = 114 * Math.cos(theta);
  const foot = [323, 284], head = [323, 284 - h];
  return <g>
    <Level y={284 - 228 * ceiling} x={80} label={ceiling + " m"}/>
    <path d="M150 312L181 264H459L490 312Z" stroke={ink} fill={grid}/>
    {[-1, 1].map(sign => {
      const elbow = [323 + sign * r, 284 - h / 2 + sign * 9];
      const a = [foot[0] + sign * 35, foot[1] + sign * 9], b = [head[0] + sign * 35, head[1] + sign * 9];
      elbow[0] += sign * 35;
      return <g key={sign}><Bar a={a} b={elbow} w={22} color={brass}/><Bar a={elbow} b={b} w={22}/>
        {[a, elbow, b].map(([x, y], i) => <Pin key={i} x={x} y={y}/>)}</g>;
    })}
    <path d={`M179 ${head[1] + 14}l55 -35h231l-55 35Z`} fill={paper} stroke={ink} strokeWidth="2"/>
    <path d={`M179 ${head[1] + 14}h231v8H179Z`} fill={ink}/>
    <Pin x={288} y={head[1] - 9}/><Pin x={358} y={head[1] + 9}/>
    <text x="35" y="335">M333</text><text x="490" y="282">2a sin θ</text>
  </g>;
}
function Robot({ p: [limit, travel], scara }) {
  let pivots;
  if (scara) pivots = [[125, 272], [125, 105], [268, 91], [422, 116], [422, 278 - 310 * (travel - 0.08)]];
  else {
    const f = tierFixture("M246");
    const q = [travel, travel, travel, travel, -travel, -travel];
    const frame = tierPoseAt(f, q);
    pivots = [[104, 274], ...frame.origins, frame.centres.at(-1)].map(([x, y, z], i) => i ? [104 + x * 268 - 40 * y, 293 - 94 * z] : [104, 293]);
  }
  return <g>
    <Level x={190} y={scara ? 290 - limit * 310 : 293 - limit * 94} label={limit + " m"}/>

    {pivots.slice(1).map((v, i) => <Bar key={i} a={pivots[i]} b={v} w={Math.max(11, 40 - i * 5)} color={i % 2 ? lime : brass}/>)}
    {pivots.slice(1).map(([x, y], i) => <Pin key={i} x={x} y={y} r={Math.max(6, 20 - i * 2)}/>)}
    <path d="M54 312V293H73V270H160V293H180V312Z" stroke={ink} strokeWidth="2" fill={grid}/>
    <text x="34" y="335">{scara ? "M247" : "M246"}</text>
  </g>;
}
function Mill({ p: [limit, travel] }) {
  const z = 121 - travel / 90;
  return <g stroke={ink} strokeWidth="2">
    <path d="M100 310V37H370V67H145V310Z" fill={grid}/><path d="M75 311V276H529V311Z" fill={ink}/>
    <path d="M180 249H480V277H180Z" fill={grid}/>
    <g transform="rotate(-12 328 233)">
      <rect x="220" y="219" width="216" height="28" fill={brass}/><rect x="271" y="166" width="109" height="53" fill={lime}/>
      <Pin x={327} y={234} r={20}/>
    </g>
    <g transform={`translate(313 ${z})`}>
      <path d="M-34 -88h68v59l-17 18h-34l-17 -18Z" fill={paper}/><path d="M-14 -11h28v13h-28Z" fill={ink}/>
      <path d="M-5 2H5V24L0 32L-5 24Z" fill={brass}/>
    </g>
    <path d={`M313 ${z + 32}L364 181`} strokeDasharray="5 3" stroke={blue}/>
    <circle cx="364" cy="181" r="4" fill={blue}/><text x="442" y="144" stroke="none">{limit} m²</text>
    <text x="35" y="335" stroke="none">M255</text>
  </g>;
}
function Platform({ p: [upper, spread] }) {
  const project = ([x, y], z) => [319 + x * 128 - y * 41, z + 30 * y + x * 13];
  const base = [[0,0],[1,0],[0,1],[-0.75,-1],[-1,-0.75],[1,-0.25]], top = [[0,0],[1,0],[0,1],[0,-1],[-1,0],[1,-1]];
  return <g>
    <ellipse cx="319" cy="260" rx="212" ry="52" stroke={ink} strokeWidth="2" fill={grid}/>
    {base.map((b, i) => {
      const a = project(b, 260), end = project(top[i], 91);
      return <g key={i}><Bar a={a} b={end} w={7} color={paper}/><Bar a={a} b={a.map((v,k) => (v + end[k])/2)} w={15} color={i % 2 ? lime : brass}/>
        <Pin x={a[0]} y={a[1]}/><Pin x={end[0]} y={end[1]}/></g>;
    })}
    <ellipse cx="319" cy="91" rx="205" ry="51" stroke={ink} fill={lime} fillOpacity=".25" strokeWidth="2"/>
    <Level y={65} label={upper + " m"} x={66}/><text x="34" y="335">M250</text><text x="496" y="334">± {spread} mm</text>
  </g>;
}

export function Plate({ i, p }) {
  const Component = [Crane, Robot, Lift, Mill, Robot, Platform][i];
  return <svg viewBox="0 0 640 355" aria-label="Illustrative machine schematic" role="img" className="plate">
    <defs>
      <pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill={grid}/></pattern>
      <pattern id="hatch" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M0 9L9 0" stroke={grid}/></pattern>
    </defs>
    <rect width="640" height="355" fill="url(#dots)"/>
    <path d="M31 312H612" stroke={ink} strokeWidth="1.6"/>
    <Component p={p} scara={i === 1}/>
  </svg>;
}
