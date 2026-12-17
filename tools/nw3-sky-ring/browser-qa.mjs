// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const path=pathToFileURL(resolve(process.argv[2]||'Sky-Ring-190.html')).href;
const evidence=resolve(process.argv[3]||'evidence');
await mkdir(evidence,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/tmp/chromium',headless:true,
 args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const errors=[],requests=[],tests=[];
async function page(opts={},suffix=''){
 const p=await browser.newPage({offline:true,viewport:{width:1280,height:925},...opts});
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
 p.on('request',r=>{if(!r.url().startsWith(path))requests.push(r.url());});
 await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>window.testCopy=t}}));
 await p.goto(path+suffix);
 await p.waitForFunction(()=>!!window.skyRing190?.read(),null,{timeout:15000});
 return p;
}
const b=(p,n)=>p.getByRole('button',{name:n,exact:true});
async function verdict(p,v){assert.equal(await p.locator('#verdict').innerText(),v);tests.push(v);}
try{
 const p=await page();
 assert.equal(await p.title(),'The Sky Ring · Moves №190');tests.push('Arcade title');
 assert.equal(await p.locator('[data-mutiny-scheme]').last().getAttribute('data-mutiny-scheme'),'dark');tests.push('default dark');
 assert.equal(await p.locator('.fallback').count(),0);tests.push('WebGL scene');
 await verdict(p,'Blocked');
 assert.ok((await p.locator('.hit').innerText()).includes('not first touch'));tests.push('strict witness label');
 const raw=await p.evaluate(()=>window.skyRing190.read());
 assert.equal(raw,await readFile(resolve(evidence,'graph-catch.json'),'utf8'));tests.push('Node and Chromium bytes agree');
 assert.equal(await p.evaluate(x=>window.skyRing190.verify(x),raw),true);tests.push('independent browser read');
 await p.screenshot({path:resolve(evidence,'190-witness.jpg'),type:'jpeg',quality:91});
 await b(p,'Rooftop').click();
 await p.screenshot({path:resolve(evidence,'190-rooftop.jpg'),type:'jpeg',quality:89});
 await b(p,'Copy JSON').click();
 assert.equal(await p.evaluate(()=>window.testCopy),raw);tests.push('clipboard exact packet');
 await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:null,configurable:true}));
 await b(p,'Copy JSON').click();
 assert.equal(await p.getByLabel('Checked JSON').inputValue(),raw);
 assert.equal(await p.getByLabel('Checked JSON').evaluate(x=>x.selectionEnd-x.selectionStart),raw.length);tests.push('textarea fallback exact packet');
 await b(p,'Inset planter').click();await verdict(p,'Clear');
 await p.locator('input[name=radiusMm]').focus(); await p.keyboard.press('ArrowUp');await verdict(p,'Stale result');
 assert.equal(await b(p,'Copy JSON').isEnabled(),false);tests.push('stale packet copy disabled');
 await b(p,'Run all checks').click();await verdict(p,'Clear');
 await b(p,'Missing bounds').click();await verdict(p,'Not proven');
 assert.ok((await p.locator('.figs').innerText()).includes('EMPTY prefix'));tests.push('EMPTY prefix displayed');
 assert.ok((await p.locator('.figs').innerText()).includes('Missing column bounds'));tests.push('named stop');
 await b(p,'Toggle light or dark theme').click();
 assert.equal(await p.locator('[data-mutiny-scheme]').last().getAttribute('data-mutiny-scheme'),'light');tests.push('provider light toggle');
 await p.screenshot({path:resolve(evidence,'190-light.jpg'),type:'jpeg',quality:84});
 await p.close();
 const p2=await page({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'},'?clip');
 assert.equal(await p2.evaluate(()=>document.documentElement.scrollWidth<=390),true);
 assert.equal(await b(p2,'Play reel').isVisible(),true);tests.push('390px and reduced motion clip');
 await p2.screenshot({path:resolve(evidence,'190-phone.jpg'),type:'jpeg',quality:87});await p2.close();
 const p3=await page({},'?clip');assert.equal(await b(p3,'Pause reel').isVisible(),true);tests.push('autoplay clip');
 await p3.evaluate(()=>window.skyRing190.seek(3.56));
 await p3.waitForFunction(()=>document.querySelector('.reel-caption').textContent.includes('WITNESS AT 15°'));tests.push('exact frame seek holds witness');
 await p3.screenshot({path:resolve(evidence,'190-clip.jpg'),type:'jpeg',quality:88});await p3.close();
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);tests.push('offline, no external requests or page errors');
 console.log(JSON.stringify({engine:'Chromium with SwiftShader',tests,errors,requests},null,2));
}finally{await browser.close();}
