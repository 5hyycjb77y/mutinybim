import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = process.argv[2];
const require = createRequire(path.join(process.cwd(), "package.json"));
const pdfRoot = path.dirname(require.resolve("pdfjs-dist/package.json"));
const { getDocument } = await import(pathToFileURL(path.join(pdfRoot, "legacy/build/pdf.mjs")).href);
const task = getDocument({
  data: new Uint8Array(await readFile(path.join(dir, "m101-print.pdf"))),
  standardFontDataUrl: path.join(pdfRoot, "standard_fonts") + "/",
});
try {
  const pdf = await task.promise;
  const page = await pdf.getPage(1);
  const { items } = await page.getTextContent({ disableNormalization: true });
  await writeFile(path.join(dir, "pdf-text.json"), JSON.stringify(items));
} finally {
  await task.destroy();
}
