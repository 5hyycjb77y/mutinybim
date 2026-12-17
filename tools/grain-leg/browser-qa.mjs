// SPDX-License-Identifier: Apache-2.0
// Optional QA only: stock Playwright and a Chromium build with WebGL 2.
// CHROMIUM_BIN=... node --import tsx tools/grain-leg/browser-qa.mjs file.html out
import {createRequire} from "node:module";
import {resolve,join} from "node:path";
import {mkdir,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {readRun} from "./model.mjs";
import {PRESETS} from "./questions.mjs";
const {chromium}=createRequire(import.meta.url)("playwright");
const start=performance.now();
const url=pathToFileURL(resolve(process.argv[2]??"Grain-Leg-178.html")).href;
const out=resolve(process.argv[3]??"grain-evidence");
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_BIN||undefined,
  args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]});
const report={version:browser.version(),scope:"file URL in offline Chromium with SwiftShader, not a phone or system clipboard test",presets:{},tests:[],externalRequests:[],errors:[]};
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce",offline:true});
  page.on("pageerror",e=>report.errors.push(String(e)));
  page.on("request",r=>{if(/^https?:/.test(r.url()))report.externalRequests.push(r.url())});
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{
      if(window.rejectClipboard)throw Error("synthetic denial");
      window.copied=text;
    }}});
  });
  const click=sel=>page.locator(sel).click();
  const watch=()=>page.evaluate(()=>window.grainLeg.inspect());
  const text=sel=>page.locator(sel).textContent();
  const wire=()=>page.locator("#json").inputValue();
  const inFrame=async t=>{
    const s=await page.evaluate(t=>window.grainLeg.seek(t),t);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    return s;
  };
  const noOverflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  const shot=async name=>{
    const bytes=await page.screenshot({type:"jpeg",quality:93,timeout:30000});
    if(name)await writeFile(join(out,name+".jpg"),bytes);
    return createHash("sha256").update(bytes).digest("hex");
  };
  await page.goto(url);
  assert.deepEqual([(await watch()).webgl,(await watch()).checked,(await watch()).time],[true,true,0]);
  assert.ok(await noOverflow());
  await inFrame(1.43);await shot("Review");
  report.tests.push("loads offline, WebGL2, reduced-motion pause, 1440×900");
  for(const key of Object.keys(PRESETS)){
    await click('[data-preset="'+key+'"]');
    const json=await wire(),p=JSON.parse(json);
    const r=readRun(p,PRESETS[key]);
    assert.ok(r.accepted);assert.equal(r.verdict,await text("#verdict"));
    assert.equal(await page.evaluate(j=>window.grainLeg.verify(j).accepted,json),true);
    assert.equal(await page.locator(".check").count(),7);
    if(key!=="design"){
      assert.match(await text("#reader"),/prefix only.*EMPTY prefix/);
      assert.match(await text("#verified"),/only/);
      assert.notEqual(await text("#stop"),"None");
    }
    if(key==="carry")assert.match(await text("#reason"),/95.03 mm high/);
    if(key==="fallback")assert.match(await text("#reason"),/Falls back/);
    if(key==="graze")assert.match(await text("#reason"),/unknown/);
    report.presets[key]={verdict:r.verdict,reader:await text("#reader"),verified:await text("#verified"),stop:await text("#stop"),bytes:Buffer.byteLength(json)};
  }
  await click("#copy");
  const old=await wire();
  assert.equal(await page.evaluate(()=>window.copied),old);
  await page.evaluate(()=>{window.rejectClipboard=true});
  await click("#copy");
  assert.ok(await page.evaluate(()=>{const t=document.querySelector("#json");return document.activeElement===t && t.selectionStart===0 && t.selectionEnd===t.value.length}));
  assert.equal(await wire(),old);
  report.tests.push("checked JSON string captured by clipboard stub; denied clipboard selects exact manual fallback");
  await page.locator("#speed").press("ArrowLeft");
  assert.equal(await text("#verdict"),"Stale");
  assert.equal(await wire(),"");assert.equal(await page.locator("#copy").isDisabled(),true);
  assert.equal(await page.evaluate(j=>window.grainLeg.verify(j).accepted,old),false);
  await click("#go");assert.equal(await text("#verdict"),"Clear");assert.notEqual(await wire(),old);
  report.tests.push("keyboard edit invalidates stale answer, rejects prior receipt, recheck");
  const set=async (id,val)=>{
    await page.locator("#"+id).evaluate((e,n)=>{e.value=String(n);e.dispatchEvent(new Event("input",{bubbles:true}))},val);
    assert.equal(await text("#verdict"),"Stale");await click("#go");
  };
  await set("lip",865);await set("hood",880);assert.equal(await text("#verdict"),"Blocked");
  await click('[data-preset="design"]');
  await set("radial",12);assert.equal(await text("#verdict"),"Not proven");
  assert.match(await text("#checks"),/Verified value unknown/);
  await set("radial",9);assert.equal(await text("#verdict"),"Blocked");
  await click('[data-preset="design"]');
  await set("slew",26);assert.equal(await text("#verdict"),"Blocked");
  assert.match(await text("#stop"),/coaming/);
  report.tests.push("all five fixture sliders; strict mouth, unresolved 12 mm, short 9 mm and coaming controls");
  await click('[data-preset="design"]');
  for(const name of ["pit","quay","hatch","head"]){
    await click('[data-view="'+name+'"]');
    assert.equal((await inFrame(1.43)).station,name);
  }
  await click("#pause");await page.waitForFunction(()=>window.grainLeg.inspect().time>1.43);
  await click("#pause");
  report.tests.push("all four cameras, play and pause");
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>window.scrollTo(0,0));
  await inFrame(1.43);assert.ok(await noOverflow());
  await shot("Phone-layout");
  report.tests.push("390×844 CSS viewport, no horizontal overflow");
  await page.setViewportSize({width:1600,height:900});
  await page.goto(url+"?clip");
  await page.waitForFunction(()=>window.grainLeg.inspect().time>0);
  assert.equal(await page.locator("aside").isVisible(),false);
  const first=await inFrame(1.43);assert.equal(first.station,"head");
  const head=await shot("Money-shot");
  const wide=await inFrame(6.85);assert.equal(wide.station,"quay");
  const quay=await shot("Terminal");
  assert.equal((await inFrame(8.16)).station,"hatch");
  const loader=await inFrame(12.33);assert.ok(loader.reach>12&&loader.reach<14);
  const ship=await shot("Loader");
  assert.equal((await inFrame(13.86)).reach,14);
  assert.equal(new Set([head,quay,ship]).size,3);
  await inFrame(1.43);assert.equal(await shot(),head);
  report.tests.push("clip autoplay, UI hidden, head → terminal → hatch, 14 m reach; return seek frame byte-identical");
  report.frames={head,quay,ship};
  const noGL=await browser.newPage({offline:true,viewport:{width:390,height:844}});
  noGL.on("pageerror",e=>report.errors.push(String(e)));
  await noGL.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...other){
      return /^webgl/.test(type)?null:original.call(this,type,...other);
    };
  });
  await noGL.goto(url+"?at=1.43");
  assert.equal(await noGL.locator("#noGL").isVisible(),true);
  assert.ok(await noGL.evaluate(()=>window.grainLeg.inspect().checked));
  assert.equal(await noGL.locator('[data-view="hatch"]').isDisabled(),true);
  report.tests.push("forced WebGL failure names 2D fallback, keeps checks working and disables absent cameras");
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.externalRequests,[]);
  report.durationMs=Math.round(performance.now()-start);
  await writeFile(join(out,"browser-qa.json"),JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify(report,null,2));
} finally {await browser.close();}
