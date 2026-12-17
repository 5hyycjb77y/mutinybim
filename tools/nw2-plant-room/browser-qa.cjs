// SPDX-License-Identifier: Apache-2.0
const {chromium}=require(process.env.BROWSER_DRIVER || 'playwright');
const path=require('node:path');
const {readFileSync,writeFileSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
const loc=path.resolve(process.argv[2]), b=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[],remote=[],checks=[];
try{
const p=await b.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(/^https?:/.test(r.url()))remote.push(r.url());});
await p.goto(pathToFileURL(path.join(loc,'The-Plant-Room-184.html')).href);await p.locator('.chip').getByText('Blocked',{exact:true}).waitFor();
assert.match(await p.locator('.witness').textContent(),/30\.164337/);checks.push('Blocked and exact stock bracket');
assert.equal(await p.locator('.scene canvas').count(),1);checks.push('WebGL scene');
await p.screenshot({path:path.join(loc,'evidence/184-roof.jpg'),type:'jpeg',quality:85});
await p.getByRole('button',{name:'Jump to evidence'}).click();
assert.match(await p.locator('.frame-label').textContent(),/LINK BAR × JACKSHAFT/);checks.push('Dark strike mode');
await p.screenshot({path:path.join(loc,'evidence/184-strike.jpg'),type:'jpeg',quality:88});
const json=p.getByRole('textbox',{name:'Checked witness JSON'});await p.locator('summary').click();
const browserBytes=await json.inputValue();const native=JSON.parse(readFileSync(path.join(loc,'evidence/blocked.json'),'utf8'));const browser=JSON.parse(browserBytes);assert.deepEqual(browser.driver,native.driver);assert.equal(browser.obstacles.contact.obstacle,native.obstacles.contact.obstacle);writeFileSync(path.join(loc,'evidence/blocked-browser.json'),browserBytes);checks.push('Browser checked bytes recorded for independent replay');
await p.getByLabel('Jackshaft depth').press('ArrowRight');assert.match(await p.locator('.chip').textContent(),/Stale/);
assert(await p.getByRole('button',{name:'Copy JSON'}).isDisabled());assert.equal(await json.inputValue(),'');checks.push('Stale locks old witness out');
await p.getByRole('button',{name:'Clear',exact:true}).click();assert.equal(await p.locator('.chip').textContent(),'Clear');checks.push('Clear full range');
await p.getByRole('slider',{name:'Blade pose'}).press('End');assert.match(await p.locator('.frame-label').textContent(),/DEMO ON/);checks.push('Clear travel and healthy virtual contacts may start fan');
await p.getByLabel('Virtual damper / alarm / overload inputs healthy').uncheck();assert.match(await p.locator('.frame-label').textContent(),/DEMO OFF/);checks.push('Unhealthy inputs stop fan');
await p.getByRole('button',{name:'Not proven',exact:true}).click();assert.match(await p.locator('dl').textContent(),/extents only/);checks.push('Outer bounds not exact');
await p.getByRole('button',{name:'Toggle color scheme'}).click();assert.equal(await p.locator('[data-mutiny-root]').getAttribute('data-mutiny-scheme'),'light');checks.push('Light mode');
await p.getByLabel('Stretched belt').check();assert.match(await p.locator('table').textContent(),/Belt length.*short/);checks.push('Belt short control');
await p.getByLabel('Worn pitch cam').check();assert.match(await p.locator('table').textContent(),/Tip clearance.*short/);checks.push('Tip short control');
await p.setViewportSize({width:390,height:844});await p.getByRole('button',{name:'Toggle color scheme'}).click();
await p.getByRole('button',{name:'Blocked',exact:true}).click();assert(await p.evaluate(()=>document.documentElement.scrollWidth===390));checks.push('Phone no page overflow');
await p.screenshot({path:path.join(loc,'evidence/184-phone.jpg'),type:'jpeg',quality:83});
assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);checks.push('No JS exceptions or HTTP requests');
await p.goto(pathToFileURL(path.join(loc,'The-Plant-Room-184.html')).href+'?clip');
await p.getByRole('button',{name:'Play the strike'}).waitFor();checks.push('Clip honors reduced motion');
await p.getByRole('button',{name:'Play the strike'}).click();assert.match(await p.locator('.frame-label').textContent(),/LINK BAR × JACKSHAFT/);checks.push('Reduced motion play goes directly to contact');
await p.emulateMedia({reducedMotion:'no-preference'});
await p.goto(pathToFileURL(path.join(loc,'The-Plant-Room-184.html')).href+'?clip');
await p.getByRole('button',{name:'Pause',exact:true}).waitFor();checks.push('Clip automatically plays when motion allowed');
writeFileSync(path.join(loc,'evidence/browser.json'),JSON.stringify({checks,errors,remote},null,2));
console.log(checks);
}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
