// SPDX-License-Identifier: Apache-2.0
// Actual headless Chromium (network restricted by CSP), both file:// and a disposable loopback server.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readVehicleSteerWitness } from "../../packages/bim-moves/src/geometry/vehicle-steer-witness.ts";

const htmlPath=resolve(process.argv[2]??"service-yard.html");
const screenshot=process.argv[3];
const profile=await mkdtemp(join(dirname(htmlPath),".yard-chromium-"));
const html=await readFile(htmlPath);
const server=createServer((req,res)=>{
  if(req.url!=="/"){res.writeHead(404);res.end();return;}
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end(html);
});
await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
const local="http://127.0.0.1:"+server.address().port;
const urls=[pathToFileURL(htmlPath).href,local+"/"];
const c=spawn(process.env.CHROMIUM_BIN??"chromium",["--headless=new","--no-sandbox","--disable-dev-shm-usage",
  "--disable-background-networking","--disable-component-update","--disable-default-apps","--disable-sync","--metrics-recording-only",
  "--no-first-run","--no-default-browser-check","--window-size=1440,900","--user-data-dir="+profile,"--remote-debugging-pipe","about:blank"],
  {stdio:["ignore","ignore","pipe","pipe","pipe"]});
let errlog="";
for (const stream of [c.stdio[3],c.stdio[4]]) stream.on("error",error=>{
  const diagnostic=new Error(error.message+"\nChromium stderr: "+errlog);
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(diagnostic);}
  pending.clear();
});
c.stderr.on("data",b=>{errlog=(errlog+b).slice(-3000);});
const pending=new Map(), exceptions=[], requests=[];
let id=0, buffer="";
c.stdio[4].on("data",b=>{
  buffer+=b.toString();
  for(let i=buffer.indexOf("\0");i!==-1;i=buffer.indexOf("\0")){
    const message=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);
    if(message.id){
      const p=pending.get(message.id);if(!p)continue;
      pending.delete(message.id);clearTimeout(p.timer);
      if(message.error)p.reject(new Error(JSON.stringify(message.error)));else p.resolve(message.result);
    }
    if(message.method==="Runtime.exceptionThrown") exceptions.push(message.params.exceptionDetails);
    if(message.method==="Runtime.consoleAPICalled"&&message.params.type==="error") exceptions.push(message.params.args);
    if(message.method==="Network.requestWillBeSent") requests.push(message.params.request.url);
  }
});
function command(method,params={},sessionId) {
  const cmd={id:++id,method,params,...(sessionId?{sessionId}:{})};
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(cmd.id);reject(new Error(method+" timed out: "+errlog));},18000);
    pending.set(cmd.id,{resolve,reject,timer});c.stdio[3].write(JSON.stringify(cmd)+"\0");
  });
}
const sleep=n=>new Promise(r=>setTimeout(r,n));
const successful = result => {
  assert.equal(result.exceptionDetails,undefined,JSON.stringify(result.exceptionDetails));
  return result.result.value;
};
try{
  const {targetInfos}=await command("Target.getTargets");
  const target=targetInfos.find(x=>x.type==="page");
  assert.ok(target,"Chromium page target");
  const {sessionId}=await command("Target.attachToTarget",{targetId:target.targetId,flatten:true});
  const call=(method,params)=>command(method,params,sessionId);
  const ev=expression=>call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true}).then(successful);
  await call("Runtime.enable");await call("Page.enable");await call("Network.enable");
  await call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await command("Target.activateTarget",{targetId:target.targetId});
  const wait=async(expression)=>{
    for(let i=0;i<100;i++){
      if(await ev(expression).catch(()=>false))return;
      await sleep(60);
    }
    throw new Error(await ev("document.body?.innerText?.slice(0,3000)")??"Page not ready");
  };
  const click=sel=>ev("document.querySelector("+JSON.stringify(sel)+").click()");
  const text=sel=>ev("document.querySelector("+JSON.stringify(sel)+").textContent");
  const current=()=>ev("document.querySelector('#json').value");
  async function checkCurrent() {
    const fixture=await current();
    const w=JSON.parse(fixture);
    const replay=readVehicleSteerWitness(w);
    assert.equal(replay.accepted,true,JSON.stringify(replay));
    return {fixture,w};
  }
  for(const url of urls) {
    await call("Page.navigate",{url});
    await wait("document.querySelector('#runNote')?.textContent?.includes('Independent replay accepted')");
    let {w}=await checkCurrent();
    assert.equal(w.kind,"vehicle-steer");
    assert.equal(await ev("document.documentElement.scrollWidth <= innerWidth"),true);
    for(const rig of ["all-wheel","articulated","differential","mecanum"]){
      await click("[data-rig='"+rig+"']");
      await click("[data-preset='met']");
      ({w}=await checkCurrent());
      assert.equal(w.travel.input.kind,rig);
      assert.equal(w.travel.turning.status,"met",rig+" diameter");
      assert.equal(w.obstacles.verdict,"Clear",rig+" clear");
      assert.deepEqual(w.travel.requestedRange,w.travel.verifiedRange);
      assert.match(await text("#results"),/≤/);
      await click("[data-preset='short']");
      ({w}=await checkCurrent());
      assert.equal(w.travel.turning.status,"short",rig+" diameter failure");
      assert.equal(w.obstacles.verdict,"Blocked",rig+" obstacle failure");
      if(rig==="differential"){
        assert.ok(w.obstacles.contact.at>0&&w.obstacles.contact.at<w.travel.requestedRange[1],"mid-turn contact");
      }
      assert.match(await text("#results"),/Witnessed failure/);
      assert.match(await text("#results"),/>/);
      await click("[data-preset='unknown']");
      ({w}=await checkCurrent());
      assert.equal(w.travel.turning.status,"not proven");
      assert.match(await text("#results"),/Not proven/);
      if(rig==="articulated") {
        assert.equal(w.obstacles.verdict,"Not proven");
        assert.equal(w.travel.stop,"hinge-transition");
        assert.ok(w.travel.verifiedRange[1] < w.travel.requestedRange[1]);
      }
      if(rig==="mecanum"){
        assert.equal(w.obstacles.verdict,"Not proven");
        assert.equal(w.travel.verifiedRange,null);
        assert.match(await text("#verified"),/No verified prefix/);
        assert.match(await text("#results"),/No clear prefix established/);
      }
    }
    await click("[data-preset='met']");
    const before=(await checkCurrent()).fixture;
    // On file:// some environments deny clipboard. Verify the fallback independently in both URL modes.
    await ev("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async () => {throw Error('forced clipboard denial')}}})");
    await click("#copy");
    await wait("document.querySelector('#copyStatus').textContent.includes('Clipboard unavailable')");
    assert.equal(await current(),before);
    assert.equal(await ev("document.activeElement.id==='json'&&document.activeElement.selectionEnd===document.activeElement.value.length"),true);
    // Verify the exact text sent through the Clipboard adapter, without depending on the OS clipboard.
    await ev("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s => {globalThis.__yardCopied=s}}})");
    await click("#copy");
    await wait("typeof globalThis.__yardCopied === 'string'");
    assert.equal(await ev("globalThis.__yardCopied"),before);
    await ev("(()=>{const s=document.querySelector('#control-duration');s.value='7';s.dispatchEvent(new Event('input',{bubbles:true}));})()");
    assert.equal(await current(),"","editing erases prior JSON");
    assert.equal(await ev("document.querySelector('#copy').disabled&&document.querySelector('#showJson').disabled"),true);
    assert.match(await text("#runNote"),/previous witness is no longer current/);
    assert.match(await text("#requested"),/0 to 7 s/);
    await click("#run");
    const after=await checkCurrent();
    assert.notEqual(after.fixture,before);
    assert.deepEqual(after.w.travel.requestedRange,[0,7]);
    console.log("PASS "+url+" — 4 rigs × 3 presets, all artifacts independently replayed; mid-turn contact; partial/empty prefix; clipboard fallback, exact bytes and stale-state guard");
  }
  if(screenshot) {
    await click("[data-rig='differential']"); await click("[data-preset='short']");
    const shot=await call("Page.captureScreenshot",{format:"png"});
    await writeFile(screenshot,Buffer.from(shot.data,"base64"));
  }
  assert.deepEqual(exceptions,[],"no page errors");
  const remote=requests.filter(u=>!u.startsWith("data:")&&!u.startsWith(local+"/")&&u!==urls[0]);
  assert.deepEqual(remote,[],"no external network");
  console.log("PASS zero external requests, page errors and viewport overflow (1440 × 900)");
} finally {
  await command("Browser.close").catch(()=>{});
  await new Promise(resolve => { if(c.exitCode!==null||c.signalCode!==null)resolve();
    else {const timer=setTimeout(()=>{c.kill();resolve();},2500);c.once("exit",()=>{clearTimeout(timer);resolve();});}
  });
  await new Promise(resolve=>server.close(resolve));
  await rm(profile,{force:true,recursive:true,maxRetries:4,retryDelay:100});
}
