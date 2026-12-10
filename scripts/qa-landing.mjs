import { chromium } from "playwright-core";
import fs from "node:fs";

const BASE = process.env.BASE || "http://localhost:3480";
const OUT = process.env.OUT || ".shots";
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});

const report = { consoleErrors: [], pageErrors: [], failedRequests: [], overflow: {} };

async function newPage(opts = {}) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") report.consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => report.pageErrors.push(String(e)));
  page.on("requestfailed", (r) => report.failedRequests.push(r.url()));
  return { ctx, page };
}

async function overflow(page, label) {
  report.overflow[label] = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    over: document.documentElement.scrollWidth > window.innerWidth + 1,
  }));
}

// Desktop hero, real motion (intro plays)
{
  const { ctx, page } = await newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: `${OUT}/desktop-hero.png` });
  await overflow(page, "desktop-hero");
  await ctx.close();
}

// Desktop full page, reduced motion (all content visible)
{
  const { ctx, page } = await newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/desktop-full.png`, fullPage: true });
  await overflow(page, "desktop-full");
  await ctx.close();
}

// Mobile full page, reduced motion
{
  const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", isMobile: true, hasTouch: true });
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/mobile-full.png`, fullPage: true });
  await overflow(page, "mobile-full");
  await ctx.close();
}

// Mobile hero, real motion
{
  const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(2400);
  await page.screenshot({ path: `${OUT}/mobile-hero.png` });
  await overflow(page, "mobile-hero");
  await ctx.close();
}

await browser.close();
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
