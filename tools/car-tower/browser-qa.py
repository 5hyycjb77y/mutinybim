#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Offline entry-point trial. Requires Python Playwright and Chromium (WebGL2).
CHROMIUM=/path/to/chromium python tools/car-tower/browser-qa.py car-tower.html evidence
"""
import hashlib
import json
import os
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

html = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2] if len(sys.argv) > 2 else "evidence").resolve()
out.mkdir(exist_ok=True, parents=True)
url = html.as_uri()
errors, network, checks = [], [], []
receipts = {}
report = {"entry": html.name, "sha256": hashlib.sha256(html.read_bytes()).hexdigest(),
          "checks": checks, "errors": errors, "httpRequests": network, "receipts": receipts}


def verified(test, explanation):
    if not test:
        raise AssertionError(explanation)
    checks.append(explanation)


def screen(name, full=False):
    page.screenshot(path=out / (name + ".jpg"), type="jpeg", quality=94, full_page=full)


def paint():
    page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))")


def wait(state):
    page.wait_for_selector("body[data-state=" + state + "]")
    paint()


def input_value(name, n):
    page.locator("#" + name).evaluate("""(b,n)=>{
      b.value=String(n);b.dispatchEvent(new Event('input',{bubbles:true}));
    }""", n)


def text(ident):
    return page.locator("#" + ident).text_content()


def readback(name):
    raw = page.locator("#receipt").input_value()
    receipt = json.loads(raw)
    assert receipt["schema"] == "tideglass.car-tower/1"
    data = raw.encode("utf-8")
    (out / (name + ".json")).write_bytes(data)
    receipts[name] = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "fixture": receipt["fixture"]}
    return raw


with tempfile.TemporaryDirectory(prefix="tower181-") as profile, sync_playwright() as pw:
    options = dict(headless=True, viewport={"width": 1440, "height": 900}, has_touch=True,
                   args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                         "--disable-dev-shm-usage", "--disable-background-networking", "--ignore-gpu-blocklist"])
    if os.environ.get("CHROMIUM"):
        options["executable_path"] = os.environ["CHROMIUM"]
    ctx = pw.chromium.launch_persistent_context(profile, **options)
    page = ctx.pages[0]
    page.set_default_timeout(60000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: network.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    ctx.set_offline(True)
    workers = []
    page.on("worker", lambda w: workers.append(w.url.startswith("blob:")))
    page.goto(url)
    wait("blocked")
    verified(any(workers), "Offline receipt worker launched")
    report["browser"] = page.evaluate("navigator.userAgent")
    verified(page.evaluate("!!document.querySelector('canvas').getContext('webgl2')"), "WebGL2 context on file URL")
    verified(not page.locator("#noGL").is_visible(), "Rendered scene, not fallback")
    verified(text("stop") == "Contact · B2 / Car C4", "Correct beam and car")
    verified("130 mm" in text("explain") and "Both ends clear" in text("explain"), "Clear ends with peak overlap")
    verified("prefix" in text("reader") and text("verified") == "0–7.421875%", "Rack clear-prefix boundary")
    verified(page.locator("#pointTag").is_visible(), "Witness tag at peak")
    screen("01-desk", True)
    raw = readback("rack")
    # Stub clipboard transport, not the check. Assert both exact outbound bytes and fallback selection.
    page.evaluate("""()=>Object.defineProperty(navigator,"clipboard",{configurable:true,
      value:{writeText: async s=>{window.copied=s;}}})""")
    page.locator("#copy").click()
    verified(raw == page.evaluate("window.copied"), "Clipboard write receives exact checked JSON")
    page.evaluate("""()=>{navigator.clipboard.writeText=async()=>{throw Error("Unavailable")}}""")
    page.locator("#copy").click()
    page.wait_for_selector("#receipt:visible")
    verified(page.locator("#receipt").evaluate("(e)=>e.selectionStart===0 && e.selectionEnd===e.value.length"),
             "Textarea selects complete checked JSON on clipboard refusal")
    verified(page.locator("#receipt").input_value() == raw, "Fallback has identical bytes")
    input_value("lift", 40)
    wait("stale")
    verified(text("verdict") == "Stale" and not page.locator("#copy").is_enabled(), "Pickup edit invalidates Copy")
    verified(page.locator("#receipt").input_value() == "" and not page.locator("#pointTag").is_visible(), "Stale text and point removed")
    page.locator("#check").click()
    wait("clear")
    verified("10 mm" in text("explain"), "Lower pickup solves rack case")
    page.locator("#lift").press("ArrowRight")
    wait("stale")
    page.locator("#check").click()
    wait("not_proven")
    verified("unknown" in text("explain").lower() and "unknown" in text("pose").lower(), "One keyboard notch: boundary unknown")
    page.locator("#lift").press("ArrowRight")
    page.locator("#check").click()
    wait("blocked")
    verified("10 mm" in text("explain"), "Two keyboard notches: witnessed rack case")
    input_value("height", 1800)
    wait("stale")
    verified("Stale" in text("reader") and text("verified") == "Unknown", "Height also expires verdict")
    page.evaluate("""()=>{
      document.querySelector('[data-set=rack]').click();
      document.querySelector('[data-set=standard]').click();
    }""")
    wait("clear")
    verified(text("heightValue")=="1450 mm", "Superseded in-flight answer cannot restore stale verdict")
    readback("standard")
    verified("470 mm" in text("explain") and text("verified") == "0–100%", "Standard full path")
    verified(page.locator("#rows [data-v=clear]").count() == 6, "Six station rows met")
    page.evaluate("""()=>{window.savedWorker=window.Worker; window.Worker=undefined;}""")
    page.locator("[data-set=graze]").click()
    wait("not_proven")
    readback("graze")
    verified(text("verdict")=="Not proven", "No-worker fallback uses the same reader")
    page.evaluate("""()=>{window.Worker=window.savedWorker;}""")
    verified(text("stop") == "clearance unresolved" and "prefix" in text("reader"), "Grazing has named stop and prefix")
    verified(text("verified") == "0–49.609375%" and not page.locator("#pointTag").is_visible(), "No fake grazing contact")
    page.locator("summary").click()
    verified(page.locator("#rows tr").count() == 6 and page.get_by_text("Unknown", exact=True).last.is_visible(), "Six-row ledger with unknown beyond stop")
    page.locator("summary").click()
    page.locator("[data-set=rack]").click()
    wait("blocked")
    for n in (0, 10000):
        input_value("scrub", n)
        paint()
        verified("50 mm" in text("pose") and not page.locator("#pointTag").is_visible(), "Parked B2 gap at " + str(n / 100) + "%")
    page.locator("#mid").click()
    page.locator("#box").check()
    for name in ["entry", "pit", "pickup", "robot", "valet", "grid"]:
        page.locator("[data-view=" + name + "]").click()
        paint()
        verified(page.locator("[data-view=" + name + "]").get_attribute("aria-pressed") == "true", "Switched to " + name)
        if name == "pickup":
            screen("02-beam")
        if name == "pit":
            screen("03-pit")
    page.locator("#box").uncheck()
    page.locator("#play").click()
    page.wait_for_function("document.querySelector('#scrub').valueAsNumber<5000")
    page.wait_for_function("document.querySelector('#scrub').valueAsNumber===5000")
    verified("contact" in text("pose"), "Playback holds at witness, not beyond")
    page.locator("#scene").press("ArrowLeft")
    page.locator("#scene").press("+")
    page.locator("#reset").click()
    verified(raw == page.locator("#receipt").input_value(), "Camera, scrub, envelope and playback do not change evidence")
    page.set_viewport_size({"width": 390, "height": 844})
    page.locator("[data-view=pickup]").tap()
    page.locator("[data-view=grid]").tap()
    paint()
    verified(page.evaluate("document.documentElement.scrollWidth===390"), "Phone width, touch camera switches")
    screen("04-phone", True)
    page.locator("summary").tap()
    verified(page.evaluate("document.documentElement.scrollWidth===390"), "Expanded phone ledger fits")
    page.set_viewport_size({"width": 1600, "height": 900})
    for ms, name in [(3140, "05-money"), (5350, "06-contact")]:
        page.goto(url + "?clip&frame=" + str(ms))
        page.wait_for_selector("canvas[data-phase]")
        frame = page.locator("#scene").get_attribute("data-phase")
        verified(not page.locator("header").is_visible() and not page.locator("aside").is_visible(), "Clean reel at " + str(ms) + " ms")
        screen(name)
        paint()
        verified(frame == page.locator("#scene").get_attribute("data-phase"), "Frame hold at " + str(ms) + " ms")
    page.goto(url)
    page.locator("#reel").click()
    verified(page.url.endswith("?clip"),"Local Reel link keeps file and adds clip query")
    page.wait_for_selector("canvas[data-phase]")
    page.wait_for_function("Number(document.querySelector('canvas').dataset.phase)>0")
    verified(True, "RAF clip advances without input")
    page.keyboard.press("Escape")
    page.wait_for_url(url)
    wait("blocked")
    verified("130 mm" in text("explain"),"Escape from clip returns to working proof desk")
    verified(not errors and not network, "No page exceptions or HTTP(S) requests")
    ctx.close()
report["status"] = "pass"
(out / "browser.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
print("PASS:", len(checks), "browser checks;", len(receipts), "receipts to replay through native imports")
