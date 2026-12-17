# SPDX-License-Identifier: Apache-2.0
"""Optional capture replay: python browser-qa.py night-bridge.html evidence
Requires Python Playwright and Chromium. Set CHROME_BIN for a local binary.
"""
import hashlib
import json
import os
from pathlib import Path
import sys
from time import monotonic
from playwright.sync_api import sync_playwright

file = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]).resolve()
out.mkdir(parents=True, exist_ok=True)
started = monotonic()
errors, requests, logs = [], [], {}
url = file.as_uri()
opts = dict(headless=True, args=[
    "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--disable-dev-shm-usage"])
if os.getenv("CHROME_BIN"):
    opts["executable_path"] = os.environ["CHROME_BIN"]


def page_for(browser, suffix="", size=(1320, 890), fallback=False):
    page = browser.new_page(viewport=dict(width=size[0], height=size[1]),
                            has_touch=size[0] < 500, offline=True)
    page.set_default_timeout(60000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: requests.append(r.url) if not r.url.startswith(url) else None)
    if fallback:
        page.add_init_script("""
          const get=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(name,...args){
            if(name==='webgl2')return null;
            return get.call(this,name,...args);
          };
          Object.defineProperty(navigator,'clipboard',{value:null});
        """)
    else:
        page.add_init_script("""
          Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.testCopy=t}}});
        """)
    page.goto(url+suffix)
    page.wait_for_function('!!window.bridge180 && bridge180.read().length>1000')
    return page


def photo(page, name, full=False):
    page.screenshot(path=str(out / name), type="jpeg", quality=92, full_page=full)
    print("captured", name, flush=True)


def test_result(page, name, verdict):
    raw = page.evaluate('bridge180.read()')
    assert page.locator('#verdict').inner_text() == verdict
    assert page.locator('#json').input_value() == raw
    assert page.evaluate('bridge180.verify(bridge180.read()).ok')
    if (out / (name+'.json')).exists():
        assert (out / (name+'.json')).read_bytes() == raw.encode()
    logs[name] = {
        'verdict': verdict, 'reader': page.locator('#reader').inner_text(),
        'prefix': page.locator('#prefix').inner_text(),
        'receiptSHA256': hashlib.sha256(raw.encode()).hexdigest(),
    }


with sync_playwright() as p:
    browser = p.chromium.launch(**opts)
    logs['chromium'] = browser.version
    page = page_for(browser, '?clip', (1600, 900))
    assert page.evaluate('bridge180.state().engine') == 'WebGL 2'
    page.wait_for_function('bridge180.state().filmTime>0')
    assert not page.locator('header').is_visible()
    page.evaluate('bridge180.clipAt(11.55)')
    photo(page, '01-MONEY.jpg')
    frame_hash = 'async()=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(document.querySelector("canvas").toDataURL())))).join("-")'
    first = page.evaluate(frame_hash)
    page.evaluate('bridge180.clipAt(1.4)')
    photo(page, '02-rack.jpg')
    page.evaluate('bridge180.clipAt(11.55)')
    assert page.evaluate(frame_hash) == first
    logs['clipReplay'] = 'same canvas SHA-256 after jumping 11.55 → 1.4 → 11.55 s'
    page.close()
    page = page_for(browser, '?clip&run=early', (1280, 720))
    page.evaluate('bridge180.clipAt(12.25)')
    assert page.evaluate('bridge180.state().t') == 60
    photo(page, '03-tip.jpg')
    page.close()

    page = page_for(browser)
    test_result(page, 'met', 'Clear')
    photo(page, '04-desk.jpg', full=True)
    page.locator('#early').click()
    test_result(page, 'early', 'Blocked')
    assert page.locator('#pin').is_visible()
    assert page.locator('#verified').inner_text() == '0–57.578125 s'
    page.locator('#receipt summary').click()
    page.locator('#copy').click()
    assert page.evaluate('testCopy===bridge180.read()')
    logs['copy'] = 'Mock clipboard exactly matches the checked JSON'
    page.locator('#depart').press('ArrowRight')
    assert page.locator('#verdict').inner_text() == 'Stale'
    assert page.locator('#copy').is_disabled()
    assert page.evaluate('bridge180.read()') == ''
    assert page.locator('#json').input_value() == ''
    assert not page.locator('#pin').is_visible()
    page.locator('#check').click()
    assert page.evaluate('bridge180.card().depart===1 && bridge180.verify(bridge180.read()).ok')
    logs['stale'] = 'Cast-off edit revoked copy, reader and pin. Reissued against the edited order.'
    page.locator('#boundary').click()
    test_result(page, 'boundary', 'Not proven')
    assert '34.86328125' in page.locator('#prefix').inner_text()
    assert page.locator('#rows tr').count()==5
    photo(page, '05-boundary.jpg', full=True)
    for i, site in enumerate(['M174','M178','M176','M177','M179']):
        page.locator('#'+site).click()
        page.locator('#arrive').click()
        assert page.evaluate('bridge180.state().selected')==i
    page.locator('#survey').click()
    page.locator('#stroke').click()
    page.wait_for_function("bridge180.state().t>=290 && bridge180.state().t<325")
    page.locator('#stroke').click()
    assert page.evaluate('bridge180.state().shot') == 'survey'
    logs['stations'] = 'All five selected; arrival, plan and opening playback exercised'
    page.close()

    page = page_for(browser, size=(390, 844))
    page.locator('#early').tap()
    assert page.locator('#verdict').inner_text() == 'Blocked'
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.evaluate('scrollTo(0,0)')
    photo(page, '06-phone.jpg')
    logs['mobile'] = '390 × 844 Chromium emulation; touch preset, pin and no horizontal overflow'
    page.close()

    page = page_for(browser, fallback=True)
    assert page.evaluate('bridge180.state().engine') == '2D fallback'
    page.locator('#receipt summary').click()
    page.locator('#copy').click()
    assert page.evaluate("document.querySelector('#json').selectionEnd===bridge180.read().length && document.querySelector('#json').selectionStart===0")
    logs['fallback'] = 'Forced WebGL2 refusal and clipboard unavailable; entire receipt selected'
    page.close()
    browser.close()
logs.update(dict(errors=errors,externalRequests=requests,elapsedSeconds=round(monotonic()-started,2)))
(out/'browser.json').write_text(json.dumps(logs,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(logs,ensure_ascii=False,indent=2))
assert not errors and not requests
