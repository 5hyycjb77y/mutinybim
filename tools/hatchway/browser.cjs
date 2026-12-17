// SPDX-License-Identifier: Apache-2.0
const assert=require("node:assert/strict"), fs=require("node:fs"),path=require("node:path"),{pathToFileURL}=require("node:url");
const root=path.resolve(__dirname,"../../../../..");
const pw=process.env.PLAYWRIGHT_MODULE??path.resolve(root,"avonland-soundscape/node_modules/playwright");
const {chromium}=require(pw);
(async()=> {
 const out=path.resolve(process.argv[2]);const url=pathToFileURL(path.join(out,"The-Hatchway-186.html")).href;
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN??"/tmp/chromium",args:["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 const checks=[], net=[], errors=[],pass=name=>checks.push(name);
 try{
 const ctx=await b.newContext({viewport:{width:1440,height:900},reducedMotion:"reduce",offline:true});
 ctx.on("request",r=>{if(!/^(file|data):/.test(r.url()))net.push(r.url());});
 ctx.on("page",pg=>pg.on("pageerror",e=>errors.push(e.message)));
 await ctx.addInitScript(()=>{Object.defineProperty(navigator,"clipboard",{get(){return {writeText:()=>Promise.reject(new Error("test fallback"))}}})});
 const p=await ctx.newPage();const text=id=>p.locator("#"+id).textContent();
 await p.goto(url);await p.locator("#reader").waitFor();
 assert.equal(await text("reader"),"Accepted");assert.equal(await text("verdict"),"Blocked");pass("reader accepts Blocked default");
 assert.match(await text("witness"),/59.74°|59.74|59.7|59.8/);pass("witness marked as one pose");
 await p.getByRole("button",{name:"Detail"}).click();await p.locator("#play").click();assert.match(await text("frame-angle"),/CONTACT/);pass("reduced motion advances directly to witness");
 assert.equal(await p.locator(".scene canvas").count(),1);pass("actual WebGL canvas");
 await p.screenshot({path:path.join(out,"186-contact.jpg"),type:"jpeg",quality:94});
 await p.getByRole("button",{name:"Copy JSON"}).click();
 const ta=p.getByRole("textbox",{name:"Exact checked JSON"});await ta.waitFor();
 const w=await ta.inputValue();assert.deepEqual(JSON.parse(w),JSON.parse(fs.readFileSync(path.join(out,"186-blocked.json"),"utf8")));pass("textarea fallback is exactly same checked packet as native");
 await p.getByRole("slider",{name:"Tray height"}).press("ArrowUp");assert.match(await text("verdict"),/Stale/);assert.equal(await p.getByRole("button",{name:"Copy JSON"}).isDisabled(),true);assert.equal(await ta.count(),0);pass("fixture edits stale prior JSON and prevent copying");
 await p.getByRole("button",{name:"Check fixture"}).click();assert.equal(await text("reader"),"Accepted");pass("edited fixture checks again");
 await p.locator("[data-preset=clear]").click();assert.equal(await text("verdict"),"Clear");assert.match(await text("verified"),/0°–110°/);pass("clear includes full range");
 await p.locator("[data-preset=unknown]").click();assert.equal(await text("verdict"),"Not proven");assert.match(await text("verified"),/prefix only/);assert.match(await text("stop"),/unresolved/);pass("unknown shows prefix and reason");
 await p.getByRole("button",{name:"Switch to light theme"}).click();assert.equal(await p.getByRole("button",{name:"Switch to dark theme"}).count(),1);pass("light scheme works");
 await p.setViewportSize({width:390,height:844});
 await p.locator("[data-preset=blocked]").click();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));pass("390px viewport without horizontal overflow");
 await p.getByRole("button",{name:"Vault"}).click();assert.match(await p.locator(".flag").textContent(),/VAULT/);pass("vault camera is reachable");
 await p.screenshot({path:path.join(out,"186-phone.jpg"),type:"jpeg",quality:91});
 await p.goto(url+"?clip");assert.equal(await p.locator(".clip .scene canvas").count(),1);assert.equal(await p.locator(".clip .controls").isVisible(),false);pass("isolated clip camera works");
 assert.deepEqual(errors,[]);assert.deepEqual(net,[]);pass("no external requests or page errors");
 fs.writeFileSync(path.join(out,"browser.json"),JSON.stringify({checks,errors,net,version:b.version()},null,2));
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
