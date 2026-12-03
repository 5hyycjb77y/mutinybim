import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [output, playwrightPath, executablePath, port = "3000"] = process.argv.slice(2);
assert.ok(output && playwrightPath && executablePath, "Supply output directory, Playwright module, and Chromium executable.");
assert.match(port, /^\d+$/);
const require = createRequire(path.join(process.cwd(), "package.json"));
const { clientProtocol } = require("@permitzip/bim-sync");
const { chromium } = await import(pathToFileURL(playwrightPath).href);
const origin = "http://127.0.0.1:" + port;
const actor = { id: "print-replay", name: "Print replay", kind: "human" };
const modelId = "showcase-demo";
const viewId = "view-legacy-print-replay";
const viewportId = "vp-legacy-print-replay";
const sheetId = "sheet-m101";

function receive(socket, check) {
  return new Promise((resolve, reject) => {
    function clean() {
      clearTimeout(timer);
      socket.removeEventListener("message", handle);
      socket.removeEventListener("error", failed);
    }
    function failed() {
      clean();
      reject(new Error("Local showcase socket error"));
    }
    function handle(event) {
      const message = JSON.parse(event.data);
      if (message.type === "error") {
        clean();
        reject(new Error(JSON.stringify(message)));
      } else if (check(message)) {
        clean();
        resolve(message);
      }
    }
    const timer = setTimeout(failed, 15000);
    socket.addEventListener("message", handle);
    socket.addEventListener("error", failed);
  });
}

const socket = new WebSocket(origin.replace("http:", "ws:") + "/sync");
let revision;
try {
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const welcome = receive(socket, (msg) => msg.type === "welcome");
  socket.send(JSON.stringify({ type: "hello", actor, modelId, lastRevision: -1, protocol: clientProtocol() }));
  const { model } = await welcome;
  assert.ok(model.elements["keynotes-m101"].fieldBlock?.table?.graphics || model.elements["keynotes-m101"].block?.table?.graphics);
  revision = model.revision;
  const commands = [
    {
      type: "create_view", viewId, name: "Legacy RTU Replay", viewType: "schedule",
      props: {
        discipline: "mechanical",
        schedule: {
          title: "LEGACY RTU REPLAY",
          category: "mechanical_equipment",
          columns: [{ field: "mark", heading: "LEGACY MARK", widthMm: 45 }, { field: "mca", heading: "LEGACY MCA", widthMm: 45 }],
          filters: [{ field: "mark", op: "contains", value: "RTU" }],
        },
      },
    },
    { type: "place_viewport", viewportId, sheetId, viewId, center: { x: 687, y: 390 } },
  ];
  for (const command of commands) {
    if (model.elements[command.viewportId ?? command.viewId]) continue;
    const idempotencyKey = randomUUID();
    const receipt = receive(socket, (msg) => msg.type === "outcome" && msg.idempotencyKey === idempotencyKey);
    socket.send(JSON.stringify({ type: "command", request: { actor, baseRevision: revision, idempotencyKey, command } }));
    const { outcome } = await receipt;
    assert.equal(outcome.status, "committed", JSON.stringify(outcome));
    revision = outcome.revision;
  }
} finally {
  socket.close();
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ["--enable-unsafe-swiftshader", "--disable-background-networking"] });
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  await page.goto(origin + "/m/showcase-demo?view=plan");
  await page.getByTestId("sheet-row-M-101").getByRole("button", { name: /^M-101/ }).click({ timeout: 90000 });
  const live = page.getByTestId("drawing-paper").locator("div > svg").first();
  await live.locator("text").filter({ hasText: "LEGACY RTU REPLAY" }).waitFor({ timeout: 30000 });
  const svg = await live.evaluate((el) => el.outerHTML);
  await writeFile(path.join(output, "m101-live.svg"), svg);
  await page.getByTestId("ribbon-tab-sheets").click();
  await page.getByTestId("print-pdf").click();
  const dialog = page.getByRole("dialog", { name: "Print M-101 to PDF" });
  assert.match(await dialog.innerText(), new RegExp("prints from Rev " + revision + "\\."));
  const pdf = page.waitForEvent("download");
  await dialog.getByTestId("print-pdf-confirm").click();
  const downloaded = await pdf;
  assert.equal(downloaded.suggestedFilename(), "M-101-rev" + revision + ".pdf");
  await downloaded.saveAs(path.join(output, "m101-print.pdf"));
  console.log(JSON.stringify({ revision, live: "m101-live.svg", print: downloaded.suggestedFilename() }));
} finally {
  await browser.close();
}
