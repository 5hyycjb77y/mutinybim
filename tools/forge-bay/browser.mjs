// SPDX-License-Identifier: Apache-2.0
/** Playwright is an optional QA host, not an HTML dependency. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const req=createRequire(import.meta.url);
export async function inspectBrowser(url,output,{packets,hash,presets,replay}){
  const {chromium}=req("playwright");
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined,
    args:["--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const errors=[],network=[],report={version:browser.version(),controls:[],screens:{},network,errors};
  const pass=(name)=>{report.controls.push(name);console.log("Browser · "+name);};
  const picture=async(page,name,fullPage=false)=>{
    const path=resolve(output,name+".jpg"),buf=await page.screenshot({path,fullPage,type:"jpeg",quality:94});
    report.screens[name]=hash(buf);
    return buf;
  };
  try{
    const ctx=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:"reduce",offline:true});
    ctx.on("request",r=>{if(!r.url().startsWith("file:")&&!r.url().startsWith("data:"))network.push(r.url());});
    ctx.on("page",p=>p.on("pageerror",e=>errors.push(e.message)));
    const page=await ctx.newPage();
    page.setDefaultTimeout(10000);
    const v=id=>page.locator("#"+id),txt=id=>v(id).textContent();
    const click=name=>page.locator("[data-preset="+name+"]").click();
    const frame=c=>page.waitForFunction(c=>document.documentElement.dataset.rendered===c,c);
    const wire=()=>v("receipt").inputValue();
    const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const slider=(id,value)=>v(id).evaluate((e,value)=>{e.value=String(value);e.dispatchEvent(new Event("input",{bubbles:true}));},value);
    const canvasDigest=async()=>hash(await page.evaluate(()=>document.querySelector("#bay").toDataURL("image/jpeg",.8)));
    await page.goto(url);
    await frame("press");
    assert.equal(await txt("play"),"Play");assert.equal(await v("fallback").isVisible(),false);
    await noOverflow();
    assert.equal(await page.locator("#checks .test").count(),9);
    pass("offline WebGL at 1440×900 · reduced-motion pause · 9 requirement rows");
    for(const [k,w] of Object.entries(packets)){
      await click(k);
      const a=w.answer;
      assert.equal(await txt("verdict"),({clear:"Clear",not_proven:"Not proven",blocked:"Blocked"})[a.status]);
      assert.equal(await txt("requested"),"0–16 s");
      assert.equal(await txt("verified"),"0–"+a.clearUntil+" s");
      assert.equal(await txt("reader"),a.clearUntil===16?"Accepted · full lift":"Accepted · prefix only");
      const raw=await wire();assert.equal(replay(JSON.parse(raw),presets[k]).status,"ok");
      assert.equal(hash(raw),hash(JSON.stringify(w)),k+" page → native receipt");
      if(k==="catch"){
        await frame("toe");
        await page.locator("#spot b").waitFor({state:"visible"});
        assert.match(await txt("prefix"),/toe: EMPTY prefix/);
        await picture(page,"forge-catch",true);
      }
      if(k==="graze"){
        await page.locator("#spot b").waitFor({state:"hidden"});
        assert.match(await txt("stop"),/Grazing/);
        assert.match(await page.locator(".test[data-check=toe]").textContent(),/Unknown/);
        await picture(page,"forge-graze");
      }
      if(k==="lag")assert.match(await txt("prefix"),/brakeRun: prefix only/);
      pass(k+" · exact native wire + verdict, limits and coverage");
    }
    await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async()=>{throw Error("denied");}}}));
    await v("copy").click();
    assert.equal(await v("receipt").evaluate(e=>document.activeElement===e&&e.selectionStart===0&&e.selectionEnd===e.value.length),true);
    assert.equal(hash(await wire()),hash(JSON.stringify(packets.lag)));
    await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.captured=text;}}}));
    await v("copy").click();
    assert.equal(hash(await page.evaluate(()=>window.captured)),hash(await wire()));
    pass("clipboard denial selects exact JSON · successful stub receives identical wire");
    await v("wire").evaluate(e=>e.open=false);
    for(const [id,x] of [["swing",5],["lag",.5],["drop",6600]]){
      await slider(id,x);
      assert.equal(await txt("verdict"),"Stale");
      assert.equal(await v("copy").isDisabled(),true);assert.equal(await wire(),"");
      assert.equal(await page.locator("[data-state=stale]").count(),10);
      await v("check").click();
      assert.ok((await wire()).length>1000);
      assert.equal(JSON.parse(await wire()).fixture[id],x);
    }
    assert.match(await txt("prefix"),/head: EMPTY prefix/);
    assert.match(await page.locator(".test[data-check=run]").textContent(),/Unknown/);
    pass("3 slider edits stale all rows and invalidate copying · head equality stays unknown");
    await click("clear");
    const shots=await page.locator(".test").evaluateAll(bs=>bs.map(b=>b.dataset.check));
    assert.equal(new Set(shots).size,9);
    for(const shot of shots){
      await page.locator(".test[data-check="+shot+"]").click();
      await frame(shot);
      assert.equal(await v("camera").inputValue(),shot);
      assert.ok((await txt("position")).length>0);
    }
    pass("9 check → camera links, no dropped view");
    await v("camera").selectOption("plan");await frame("plan");
    await page.evaluate(()=>window.scrollTo(0,0));await picture(page,"forge-plan");
    await v("camera").selectOption("run");await frame("run");await slider("time",11);
    await page.waitForFunction(()=>document.querySelector("#clock").textContent.startsWith("11.00"));
    assert.match(await txt("position"),/18.00 \/ 10.50 \/ 6.80/);
    const before=await canvasDigest(),box=await v("bay").boundingBox();
    await page.mouse.move(box.x+290,box.y+250);await page.mouse.down();await page.mouse.move(box.x+425,box.y+310);await page.mouse.up();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
    assert.notEqual(await canvasDigest(),before);
    await v("reset").click();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
    assert.equal(await canvasDigest(),before);
    pass("scrub intercept · orbit changes render · reset restores identical frame");
    const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",offline:true});
    phone.on("pageerror",e=>errors.push(e.message));
    await phone.goto(url);
    await phone.locator("[data-preset=catch]").tap();
    assert.equal(await phone.locator("#verdict").textContent(),"Blocked");
    assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await picture(phone,"forge-mobile",true);await phone.close();
    pass("390×844 Chromium touch preset · no horizontal overflow");
    const noGL=await ctx.newPage();
    await noGL.addInitScript(()=>{
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(kind,...args){return kind==="webgl2"?null:original.call(this,kind,...args);};
    });
    await noGL.goto(url);
    assert.equal(await noGL.locator("#fallback").isVisible(),true);
    await noGL.locator("[data-preset=catch]").click();
    assert.equal(hash(await noGL.locator("#receipt").inputValue()),hash(JSON.stringify(packets.catch)));
    await noGL.close();
    pass("forced WebGL loss at boot → usable 2D map and same proof");
    // Seek by advancing the browser clock, not by driving app state from QA.
    const time=await ctx.newPage();
    await time.clock.install({time:new Date("2026-01-01T00:00:00Z")});
    await time.clock.pauseAt(new Date("2026-01-01T00:00:01Z"));
    await time.goto(url);
    for(const [name,seconds,shot] of [["catch",11,"toe"],["graze",10.91796875,"toe"],["clear",16,"run"]]){
      await time.locator("[data-preset="+name+"]").evaluate(b=>b.click());
      await time.locator("#transfer").evaluate(b=>b.click());
      await time.clock.fastForward(16230);
      assert.equal(await time.locator("#camera").inputValue(),shot);
      assert.equal(await time.locator("#clock").textContent(),seconds.toFixed(2)+" / 16 s");
      assert.equal(await time.locator("#play").textContent(),seconds===16?"Replay":"Play");
    }
    await time.clock.resume();await time.close();pass("transfer auto-stop at contact, verified prefix or end");
    await page.setViewportSize({width:1920,height:1080});
    await page.goto(url+"?clip&frame=3.18");await frame("press");
    assert.equal(await page.locator(".panel").isVisible(),false);
    assert.equal(await page.locator("header").isVisible(),false);
    assert.equal(await page.locator(".camera").isVisible(),false);
    assert.equal(await txt("clock"),"3.18 / 6 s");
    await picture(page,"forge-bay-177");
    const money=await canvasDigest();
    await page.reload();await frame("press");assert.equal(await canvasDigest(),money);
    pass("1920×1080 clip · no chrome · frame 3.18 identical across reload");
    await page.setViewportSize({width:960,height:540});
    await page.goto(url+"?clip");await frame("press");
    const now=await txt("clock");
    await page.waitForFunction(now=>document.querySelector("#clock").textContent!==now,now);
    assert.notEqual(await canvasDigest(),money);
    pass("unattended ?clip plays");
    assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
    pass("no page exceptions or external requests");
  }finally{await browser.close();}
  return report;
}
