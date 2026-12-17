// SPDX-License-Identifier: Apache-2.0
import {issue,verify} from './passage.mjs';
import {runs,sites,END,progress,eventTime,mastY,valid,ship} from './yard.mjs';
import {viewport,reel} from './director.mjs';

const $=id=>document.getElementById(id);
const put=(id,x)=>{$(id).textContent=x};
const press=(id,yes)=>$(id).setAttribute('aria-pressed',String(yes));
const pad=x=>String(x).padStart(2,'0');
const clock=t=>'02:'+pad(Math.floor(t/60))+':'+pad(Math.floor(t%60));
const clean=x=>Object.is(x,-0)?'0':String(x);
const label={clear:'Clear',blocked:'Blocked',not_proven:'Not proven',met:'Met',short:'Short','not proven':'Not proven'};
const colour=k=>k==='clear'||k==='met'?'met':k==='blocked'||k==='short'?'short':'unknown';
const range=t=>t==null?'EMPTY prefix':'0–'+clean(t)+' s';
const px=new URLSearchParams(location.search), clip=px.has('clip');
if(clip)document.body.classList.add('clip');
const canvas=$('harbour'), view=viewport(canvas);
const poses=['watch','deck','survey','close'];
let freshPlayback=true;
let f,raw='',answer=null,selected=0,t=94,shot='watch',yaw=0,zoom=1,animation=null,frame=0,cardID=0,filmTime=-1;

function selectCamera(mode='watch'){
  shot=mode;yaw=0;zoom=1;filmTime=-1;
  for(const id of poses)press(id,mode===id);
}
function selectStation(i){
  selected=i;
  for(const [j,s] of sites.entries())press(s.id,j===i);
  const s=sites[i];
  put('schedule',s.place+' · opens '+clock(s.start)+' to '+clock(s.end));
  $('close').hidden=i!==0;
  $('peek').hidden=i!==0||!answer?.contactPin;
  if(i!==0&&shot==='close')selectCamera('watch');
}
function draw(){
  const s=sites[selected],p=progress(s,t);
  const pinned=!!answer?.contactPin&&Math.abs(t-answer.contactPin.time)<.00001&&selected===0;
  let conf={shot:shot==='close'?(answer?.contactPin&&t>=52&&t<=67?'hit':'rack'):shot,k:.5,yaw,zoom};
  if(filmTime>=0)conf=reel(f,filmTime);
  view.draw(f,t,selected,{...conf,witness:pinned});
  if(clip)return;
  $('pin').hidden=!pinned;
  put('clock',clock(t));put('elapsed',Number(t.toFixed(1))+' s');$('timeline').value=t;
  put('cameraId',pad(selected+1)+'  /  '+s.id);
  const y=mastY(f,t);
  put('position','Cmd '+Number((p*s.stroke).toFixed(1))+s.unit+' · mast '+Number((y-s.y).toFixed(1))+' m');
  put('chainage',y>625?'Past basin':'Mast at '+Number(y.toFixed(1))+' m');
  $('vessel').setAttribute('transform','translate('+Math.min(313,6+y*.49)+' 0)');
  for(const [i,site] of sites.entries()){
    const distance=9*progress(site,t);
    $('bar'+i).setAttribute('d','M0 8V'+(22-distance)+'M0 36V'+(22+distance));
    $('bar'+i).setAttribute('stroke',i===selected?'#ffbc62':'#87b4ca');
  }
}
function invalidate(){
  if(!frame)frame=requestAnimationFrame(tick);
}
function halt(){
  animation=null;put('play',t>=END?'↻ Sail':'▸ Sail');put('stroke','▸ Open');
}
function inspectAt(time,index=selected,mode='watch'){
  freshPlayback=false;halt();selectCamera(mode);selectStation(index);
  t=Math.max(0,Math.min(END,time));invalidate();
}
function clipAt(seconds){
  animation=null;filmTime=Math.min(13,Math.max(0,seconds));
  selectStation(0);t=reel(f,filmTime).t;draw();
}
function begin(mode,start,rate,limit){
  if(animation?.mode===mode){halt();return;}
  if(mode==='sail'&&shot==='close')selectCamera();
  animation={mode,start,rate,limit,since:performance.now()};
  put('play',mode==='sail'?'Ⅱ Hold':'▸ Sail');put('stroke',mode==='open'?'Ⅱ Hold':'▸ Open');
  invalidate();
}
function tick(at){
  frame=0;
  if(animation){
    const {mode,start,rate,limit,since}=animation;
    const value=start+Math.max(0,at-since)*rate/1000;
    if(mode==='film'){
      filmTime=value%13;t=reel(f,filmTime).t;
    }else{
      t=Math.min(value,limit);
      if(mode==='sail'){
        const y=mastY(f,t);
        let next=sites.findIndex(s=>s.y+60>y);
        if(next===-1)next=sites.length-1;
        if(next!==selected)selectStation(next);
      }
      if(value>=limit){
        halt();if(mode==='sail'){freshPlayback=true;put('play','↻ Sail')}
      }
    }
  }
  draw();
  if(animation)invalidate();
}
function writeCard(){
  for(const name of ['depart','speed','skew'])$(name).value=f[name];
  put('departVal',clock(f.depart));put('speedVal',clean(f.speed/1000)+' m/s');put('skewVal',f.skew+' mm');
  for(const [key,val] of Object.entries(runs)){
    press(key,Object.keys(val).every(k=>f[k]===val[k]));
  }
  $('film').href='?clip'+(f.depart===0&&f.speed===1500?'&run=early':'');
}
function reset(text){
  ++cardID;halt();raw='';answer=null;
  $('copy').disabled=true;$('json').value='';$('receipt').open=false;
  $('pin').hidden=true;$('peek').hidden=true;
  put('copyNote','');put('reader','No current receipt');put('requested','0–680 s');put('verified','Unknown');
  put('stop','Unknown');put('prefix','');put('verdict',text);$('verdict').className='stale';
  put('summary','No checked passage');$('rows').replaceChildren();
  put('message',text==='Stale'?'Sailing orders changed. Check all five again before using the old result.':'Replaying the declared crossing schedule.');
}
function describe(a){
  if(a.contactPin)return 'The mast meets the tip girder at 02:01:00, with the leaf at 30°. Both ends clear. This is a witnessed pose, not the first contact.';
  if(a.passage==='blocked')return 'A solid pair overlaps at a checked pose. The path before the verified prefix ends is clear.';
  if(a.rows[1].mechanism==='not proven')return 'The 40 mm limit sits inside the last rounded interval. The remaining tower lift is unknown.';
  if(a.rows[1].mechanism==='short')return 'The tower skew exceeds 40 mm. A failed requirement is not a vessel collision.';
  if(a.rows.some(r=>r.timing==='short'))return 'An opening deadline is missed. The passage column reports clearance separately.';
  if(a.verdict!=='clear')return 'A separation or a strict limit could not be certified. The unchecked remainder is unknown.';
  return 'The ship clears all five moving spans. Try leaving 40 seconds early without changing any steel.';
}
function receiptRows(a){
  const clauses=[
    'Pitch travel −0.05 to 9 m inclusive · sector ≤ 85° · bearing force > 0 N',
    'Skew ≤ 40 mm · timing loop ≤ 110 m',
    '45 m span · separation from all four dolphins > 0',
    '45 m span · separation from all four dolphins > 0',
    'Open edge ≤ −8 m · against the 16 m fairway',
  ];
  const tb=$('rows');tb.replaceChildren();
  for(const [i,r] of a.rows.entries()){
    const s=sites[i],tr=tb.insertRow();
    function cell(text,sub,tone){
      const td=tr.insertCell();td.dataset.heading=tb.closest('table').tHead.rows[0].cells[td.cellIndex].textContent;
      const a=document.createElement('strong');a.textContent=text;a.className=tone||'';td.append(a);
      if(sub){
        const b=document.createElement('span');b.textContent=sub;b.className='quiet';td.append(b);
      }
    }
    cell(s.id+' · '+s.name,'Station '+s.y+' m');
    cell(label[r.passage],r.passageTo===END?'0–680 s':range(r.passageTo)+(r.passageTo===null?'':' clear'),colour(r.passage));
    cell(label[r.timing],r.timing==='not proven'?'Unknown':r.bowLeadMm+' mm',colour(r.timing));
    cell(label[r.mechanism],r.driveTo===null?'EMPTY prefix':r.driveTo<s.stroke?'To '+r.driveTo+s.unit+' only':'0–'+s.stroke+s.unit,colour(r.mechanism));
    cell(clauses[i],r.stop?'Stop: '+r.stop:null);
  }
}
function check(){
  if(!valid(f))throw Error('Invalid sailing orders');
  reset('Checking');
  try{
    const serialized=issue(f), report=verify(serialized,f);
    if(!report.ok)throw Error(report.reason);
    raw=serialized;answer=report.answer;
    const a=answer;
    put('verdict',label[a.verdict]);$('verdict').className=colour(a.verdict);
    put('message',describe(a));put('requested',range(a.requested[1]));put('verified',range(a.passagePrefix?.[1]));
    put('stop',a.stop||'None');put('reader','Accepted · '+report.graphs+' graphs + '+report.cells+' strips');
    const notes=[];
    if(!a.passagePrefix)notes.push('Passage: EMPTY prefix accepted. Subsequent clearance unknown.');
    else if(a.passagePrefix[1]<END)notes.push('Only a clear passage prefix is accepted. No clearance inferred beyond it.');
    for(const [i,r] of a.rows.entries()){
      const s=sites[i];
      if(r.driveTo<s.stroke||r.driveTo===null){
        notes.push(r.id+' drive: '+(r.driveTo==null?'EMPTY prefix':'prefix 0–'+r.driveTo+s.unit)+' of '+s.stroke+s.unit+' accepted. No later pass inferred.');
      }
    }
    put('prefix',notes.join(' '));put('summary','Ship: '+label[a.passage]+' · Order: '+label[a.status]+' · All five endpoints '+(a.rows.every(r=>r.closed==='clear'&&r.open==='clear')?'clear':'see JSON'));
    receiptRows(a);$('json').value=raw;$('copy').disabled=false;
    put('copyNote',new TextEncoder().encode(raw).length.toLocaleString('en-US')+' bytes');
  }catch(error){
    put('reader','Rejected');put('verdict','Not proven');put('message','Check failed. No result released.');
    put('stop',error.message);console.error(error);
  }
  if(answer?.contactPin)inspectAt(60,0,'close');
  else if(answer?.rows[1].mechanism!=='met')inspectAt(110,1);
  else inspectAt(Math.max(0,eventTime(sites[0],f)-6),0);
  freshPlayback=true;
}
function preset(name){
  if(!Object.hasOwn(runs,name))throw Error('Unknown preset');
  f={...runs[name]};writeCard();check();
}
for(const name of ['depart','speed','skew']){
  $(name).oninput=()=>{
    f={...f,[name]:Number($(name).value)};
    reset('Stale');writeCard();
    if(shot==='close')selectCamera('watch');
    invalidate();
  };
}
for(const name of Object.keys(runs))$(name).onclick=()=>preset(name);
for(const [i,s] of sites.entries()){
  const mark=document.createElementNS('http://www.w3.org/2000/svg','g');
  mark.setAttribute('transform','translate('+(6+s.y*.49)+' 0)');
  mark.innerHTML='<path id="bar'+i+'" stroke-width="3" /><text y="46" fill="#9ab1c0">'+pad(i+1)+'</text>';
  $('marks').append(mark);
  const b=document.createElement('button');b.id=s.id;
  const span=document.createElement('span');span.className='num';span.textContent=pad(i+1)+' / '+s.id;
  b.append(span,document.createTextNode(s.name));$('sites').append(b);
  b.onclick=()=>inspectAt(eventTime(s,f)-4,i);
}
for(const mode of poses)$(mode).onclick=()=>{selectCamera(mode);invalidate()};
$('check').onclick=check;
$('timeline').oninput=()=>{freshPlayback=false;halt();t=Number($('timeline').value);invalidate()};
$('play').onclick=()=>{
  const last=sites.at(-1);
  // Stop the camera after the stern leaves the last crossing. The checked
  // interval remains 0–680 s and can always be explored on the scrubber.
  const out=answer?.contactPin?60:Math.min(END,eventTime(last,f)+(ship.stern+18)*1000/f.speed);
  const start=freshPlayback||t>=out?Math.min(f.depart,45):t;
  freshPlayback=false;begin('sail',start,12,out);
};
$('stroke').onclick=()=>{
  const s=sites[selected];begin('open',s.start,4,s.end);
};
$('arrive').onclick=()=>inspectAt(eventTime(sites[selected],f),selected);
$('peek').onclick=()=>inspectAt(60,0,'close');
$('copy').onclick=async()=>{
  const id=cardID;
  if(!raw)return;
  if($('json').value!==raw||!verify(raw,f).ok){reset('Stale');return;}
  try{
    await navigator.clipboard.writeText(raw);
    if(id===cardID)put('copyNote','Copied checked JSON');
  }catch{
    if(id===cardID){
      $('json').focus();$('json').select();put('copyNote','Selected · copy manually');
    }
  }
};
let drag;
canvas.onpointerdown=e=>{
  if(clip)return;
  canvas.setPointerCapture(e.pointerId);drag=[e.clientX,yaw];
};
canvas.onpointermove=e=>{
  if(!drag)return;
  yaw=Math.max(-1.8,Math.min(1.8,drag[1]+(drag[0]-e.clientX)/canvas.clientWidth*2.4));invalidate();
};
canvas.onlostpointercapture=()=>{drag=null;};
canvas.onkeydown=e=>{
  if(clip)return;
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();freshPlayback=false;halt();t=Math.max(0,Math.min(END,t+(e.key==='ArrowLeft'?-1:1)));invalidate();
  }else if(e.key===' '){e.preventDefault();$('play').click()}
  else if(e.key==='Home')inspectAt(0,0);
};
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&clip)location.search='';
});
window.addEventListener('resize',invalidate);
new ResizeObserver(invalidate).observe(canvas);
put('engine','Moves · '+view.kind+' · Local replay');
window.bridge180=Object.freeze({
  clipAt, replay:()=>begin('film',0,1,13),
  inspectAt:(seconds,i=0,mode='watch')=>{inspectAt(seconds,i,mode);draw()},
  read:()=>raw,verify:value=>verify(value,f),card:()=>({...f}),
  state:()=>({selected,t,shot,filmTime,engine:view.kind}),
});
preset(px.get('run')==='early'?'early':px.get('run')==='boundary'&&!clip?'boundary':'met');
if(clip)begin('film',0,1,13);
