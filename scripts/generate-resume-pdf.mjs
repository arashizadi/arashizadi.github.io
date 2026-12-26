import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

const sourcePath = path.resolve("resume-print.html");
const pdfPath = path.resolve("Arash_Izadi_Resume.pdf");

await page.goto(pathToFileURL(sourcePath).href, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready.then(() => null));
const pdf = await page.pdf({
  format: "Letter",
  displayHeaderFooter: false,
  printBackground: true,
  preferCSSPageSize: true
});

await browser.close();

// The resume is one page. Keep the last good PDF rather than publish a longer one.
const pages = pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length ?? 0;
if (pages !== 1) throw new Error(`Expected a one-page resume, got ${pages} pages. Shorten resume-print.html.`);
await writeFile(pdfPath, pdf);
