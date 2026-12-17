// SPDX-License-Identifier: Apache-2.0
// Optional independent browser runner. No runtime Playwright dependency.
import assert from "node:assert/strict";
import {mkdir,mkdtemp,readFile,rm} from "node:fs/promises";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {read} from "./engine.mjs";
import {PRESETS} from "./linkspan-witness.mjs";

const start=performance.now(),require=createRequire(import.meta.url),{chromium}=require("playwright");
const html=resolve(process.argv[2]??"Linkspan-179.html"),file=pathToFileURL(html).href;
const dir=resolve(process.argv[3]??"evidence");
await mkdir(dir,{recursive:true});
const profile=await mkdtemp(join(process.env.TMPDIR||dir,"linkspan-chromium-"));
const bytes=await readFile(html),sha=b=>createHash("sha256").update(b).digest("hex");
const errors=[],network=[],checks=[],shots={};
const ok=(a,msg)=>{assert(a,msg);checks.push(msg)};
const ctx=await chromium.launchPersistentContext(profile,{
  headless:true,executablePath:process.env.CHROMIUM_BIN||undefined,offline:true,reducedMotion:"reduce",
  args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage","--disable-background-networking"],
  viewport:{width:1366,height:850},deviceScaleFactor:1
});
try{
  const page=await ctx.newPage();
  ctx.on("request",r=>{if(!r.url().startsWith("file:")&&!r.url().startsWith("data:"))network.push(r.url())});
  page.on("pageerror",e=>errors.push(String(e)));
  page.on("console",m=>{if(m.type()==="error"&&!m.text().includes("creating WebGL context"))errors.push(m.text())});
  await page.addInitScript(()=>{
    window.fallback=true;
    Object.defineProperty(navigator,"clipboard",{value:{writeText:async t=>{
      if(window.fallback)throw Error("clipboard unavailable");window.written=t;
    }}});
  });
  const ready=()=>page.waitForFunction(()=>window.linkspan?.ready,undefined,{timeout:20000});
  const txt=k=>page.locator("#"+k).innerText();
  async function snap(name,fullPage=false){
    const b=await page.screenshot({path:join(dir,name+".jpg"),type:"jpeg",quality:94,fullPage});
    assert(b.length>16000);shots[name]={sha256:sha(b),bytes:b.length};
  }
  const load=async url=>{await page.goto(file+url);await ready();await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))};
  await load("");
  ok(await page.evaluate(()=>window.linkspan.webgl),"Real WebGL2 renderer on file://");
  ok((await txt("verdict"))==="Blocked"&&(await txt("readerVal"))==="Accepted"&&
    (await txt("prefix")).includes("EMPTY")&&(await txt("pose")).includes("21.320"),"Catch: accepted empty clear prefix and actual contact");
  ok((await txt("prefix")).includes("raised Clear, seated Clear"),"Both parked controls clear");
  ok(await page.locator("#tides tbody tr").count()===7&&await page.locator("#beds tbody tr").count()===5,"Seven tide stations and five bed stations");
  await snap("179-instrument",true);
  await page.click("#copy");
  const manual=await page.evaluate(()=>({shown:!document.getElementById("raw").hidden,json:document.getElementById("record").value,raw:window.linkspan.json}));
  ok(manual.shown&&manual.json===manual.raw&&read(JSON.parse(manual.json),PRESETS.catch).status==="ok","Denied clipboard: full textarea fallback equals original read; accepted by a Node reader");
  await page.evaluate(()=>window.fallback=false);
  await page.click("#copy");
  ok(await page.evaluate(()=>window.written===window.linkspan.json),"Available clipboard shim receives identical bytes");
  await page.locator("#tideMm").press("ArrowRight");
  ok((await txt("verdict"))==="Stale result"&&await page.locator("#copy").isDisabled()&&
    await page.evaluate(()=>!window.linkspan.ready&&!window.linkspan.json&&!document.getElementById("record").value),"Slider invalidates result, copy and textarea");
  ok(await page.evaluate(s=>window.linkspan.verify(s).status==="rejected",manual.json),"Old tide cannot be replayed against edited fixture");
  await page.click("#solve");await ready();
  ok(await page.locator("#tides tbody tr").count()===8&&await txt("tideLabel")==="+0.65 m","Extra tide is checked and inserted");
  for(const [mode,verdict] of [["met","Clear"],["graze","Not proven"],["catch","Blocked"]]){
    await page.click("[data-mode="+mode+"]");await ready();
    const j=await page.evaluate(()=>window.linkspan.json);
    ok(await txt("verdict")===verdict&&read(JSON.parse(j),PRESETS[mode]).status==="ok",mode+": exported packet replays outside browser");
    if(mode==="graze")ok((await txt("stopVal")).includes("unresolved")&&(await txt("prefix")).includes("prefix only")&&(await txt("message")).includes("unknown"),"Grazing: partial range only, no seated claim");
  }
  for(const mm of [-2000,3000]){
    await page.click('#tides tr[data-mm="'+mm+'"] button');await ready();
    ok(await txt("verdict")==="Clear"&&(await txt("range")).includes("Blocked"),"Tide "+mm+" mm clear locally while duty box remains blocked");
  }
  await page.click('[data-shot="tunnel"]');
  ok((await txt("cam")).includes("TUNNEL"),"Passenger camera");
  await page.locator("#bedMm").press("ArrowLeft");await page.click("#solve");await ready();
  ok(await page.locator("#beds tbody tr").count()===6&&(await txt("cam")).includes("FREIGHT"),"Extra bed selects freight camera, six table rows");
  for(const shot of ["hook","wheel","upright","freight"]){
    await page.click("[data-close="+shot+"]");ok((await txt("cam")).toLowerCase().includes(shot),"Inspection camera "+shot);
  }
  await page.click("#replay");
  await page.waitForFunction(()=>!document.getElementById("motion").textContent.includes("100%"),undefined,{timeout:3000});
  await page.waitForFunction(()=>document.getElementById("motion").textContent.includes("100%"),undefined,{timeout:6000});
  checks.push("Manual deployment animates to end under reduced motion");
  await page.setViewportSize({width:390,height:844});
  await page.click('[data-mode="catch"]');await ready();await page.evaluate(()=>window.scrollTo(0,0));
  ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector("#harbour").clientWidth>320),"390 px layout, no horizontal page scroll");
  await page.locator("#harbour").dblclick();
  await page.click("#playClip");await ready();
  ok(page.url().endsWith("?clip"),"Play reel opens live clip entry");
  await page.waitForFunction(()=>document.querySelector("#reelTitle").innerText==="Five metres of tide",undefined,{timeout:12000});
  checks.push("Live RAF clip reaches the rising tide");
  await page.setViewportSize({width:1920,height:1080});
  await load("?clip&frame=9200");
  ok(await page.evaluate(()=>document.querySelector("#harbour").clientHeight===1080&&window.linkspan.webgl),"Full-height, 1920 × 1080 clip");
  const a=await page.evaluate(()=>window.linkspan.frameAt(9200));
  ok(a.h===.6&&a.angle===22.5&&a.contact.join(",")==="21.32,1.95,0.64","Timestamp 9.2 s: knuckle at actual accepted contact");
  await snap("179-contact");
  const v=await page.evaluate(()=>[2100,4100,9700,12000,16900].map(t=>window.linkspan.frameAt(t)));
  ok(v[0].angle===0&&v[1].h>v[0].h&&v[3].h>v[2].h&&v[4].h===3&&v[4].angle===0,"Low seat → lift → catch → retract → high seat");
  await snap("179-money-shot");
  const b=await page.evaluate(()=>window.linkspan.frameAt(9200));
  assert.deepEqual(a,b);
  const shot=await page.screenshot({type:"jpeg",quality:94});
  ok(shots["179-contact"].sha256===sha(shot),"Seek away and return: byte-identical contact frame");
  await page.setViewportSize({width:810,height:530});
  await load("?clip&clean&frame=15900");
  ok(await page.locator("#reelHud").isHidden(),"Clean-plate mode suppresses all text");
  await page.addInitScript(()=>{
    const old=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(k,...args){return k.startsWith("webgl")?null:old.call(this,k,...args)};
  });
  await load("");
  ok(await page.evaluate(()=>!window.linkspan.webgl&&!!document.querySelector("#alt svg")&&window.linkspan.verify(window.linkspan.json).status==="ok"),"No WebGL: scaled section and full proof still available");
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log(JSON.stringify({toy:179,node:process.version,browser:ctx.browser()?.version(),
    playwright:require("playwright/package.json").version,bytes:bytes.length,sha256:sha(bytes),
    passed:checks.length,checks,shots,network,errors,elapsedMs:Math.round(performance.now()-start)},null,2));
}finally{
  await ctx.close();await rm(profile,{recursive:true,force:true});
}
