import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/** IN10-692: with large letters the top bar's words stay inside the bar, never over a film below it. Made-up film only. */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
const PAGES = ["Explore", "Body, food and wellbeing"];
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

/** Every letter twice its size, as a phone's own large text does it. */
function doubleLetters() {
  const sizes = [...document.body.querySelectorAll("*")].map((e) => [e, parseFloat(getComputedStyle(e).fontSize)]);
  for (const [e, size] of sizes) e.style.fontSize = `${size * 2}px`;
}

/** What shows of the bar: words outside it or off the screen, buttons off the screen or over each other. */
function lookAtBar(width) {
  const bar = document.querySelector(".topbar");
  const box = bar.getBoundingClientRect();
  const wrong = [];
  const lines = [];
  const walk = document.createTreeWalker(bar, NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode()); ) {
    if (!node.data.trim() || !node.parentElement.checkVisibility()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      let [left, top, right, bottom] = [r.left, r.top, r.right, r.bottom];
      for (let e = node.parentElement; e !== bar; e = e.parentElement) {
        if (getComputedStyle(e).overflow === "visible") continue;
        const c = e.getBoundingClientRect();
        [left, top, right, bottom] = [Math.max(left, c.left), Math.max(top, c.top), Math.min(right, c.right), Math.min(bottom, c.bottom)];
      }
      if (right - left < 1 || bottom - top < (r.bottom - r.top) * 0.1) continue; // nothing of the letters shows
      if (node.parentElement.closest(".breadcrumb")) lines.push({ top, bottom });
      if (top < box.top - 1 || bottom > box.bottom + 1 || left < -1 || right > width + 1) wrong.push(`word out: ${node.data.trim()}`);
      // A line is shown whole or not at all.
      else if (bottom - top < (r.bottom - r.top) * 0.9) wrong.push(`word cut in height: ${node.data.trim()}`);
      else if (right - left < r.right - r.left - 1) wrong.push(`word cut in width: ${node.data.trim()}`);
    }
  }
  const buttons = [...bar.querySelectorAll("button")].filter((e) => e.checkVisibility()).map((e) => ({ name: e.getAttribute("aria-label") || e.textContent.trim(), r: e.getBoundingClientRect() }));
  buttons.forEach(({ name, r }, i) => {
    if (r.left < -1 || r.right > width + 1 || r.width < 20) wrong.push(`button out: ${name}`);
    for (const other of buttons.slice(i + 1)) if (Math.min(r.right, other.r.right) - Math.max(r.left, other.r.left) > 1) wrong.push(`${name} over ${other.name}`);
  });
  const middle = (Math.min(...lines.map((l) => l.top)) + Math.max(...lines.map((l) => l.bottom))) / 2;
  if (lines.length && Math.abs(middle - (box.top + box.bottom) / 2) > 4) wrong.push("the page's name is not in the middle");
  // The Help page measures everything in the bar to place 000 below it, so nothing hidden may lie further down.
  if (getComputedStyle(bar).position === "sticky") for (const e of bar.querySelectorAll("*")) {
    const r = e.getBoundingClientRect();
    if (r.height && (r.bottom > box.bottom + 1 || r.top < box.top - 1)) wrong.push(`box out: ${e.className || e.tagName}`);
  }
  const help = bar.querySelector(".top-help");
  if (help.scrollWidth > help.clientWidth + 1 || !/Need support\?/.test(help.innerText.replace(/\s+/g, " "))) wrong.push("Need support? is not whole");
  return { height: Math.round(box.height), wrong: [...new Set(wrong)] };
}

describe("the top bar with large letters", { skip: !(chromium && existsSync(chromePath)) }, () => {
  let host, browser;
  before(async () => {
    host = await startMindpalServer(root);
    browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  });
  after(async () => {
    await browser?.close();
    await host?.close();
  });

  async function open(width, height) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.addInitScript(() => localStorage.setItem("mindpal.ageGateAdult.v1", "1"));
    await page.goto(`${host.origin}#Today`, { waitUntil: "domcontentloaded" });
    const adult = page.getByRole("button", { name: /Continue · adult preview/i });
    await adult.or(page.locator("#mp-signin-name")).first().waitFor({ state: "visible" });
    if (await adult.isVisible()) await adult.click();
    await page.locator("#mp-signin-name").fill("QA");
    await page.locator("#mp-signin-user").fill("qa-bar");
    await page.locator("#mp-signin-pass").fill("made up ".repeat(2));
    await page.getByRole("button", { name: "Create local profile" }).click();
    await page.getByRole("button", { name: /No religion \/ prefer secular/i }).click();
    await page.getByRole("button", { name: /Continue with a secular space/i }).click();
    await page.getByRole("button", { name: "40–49", exact: true }).click();
    await page.getByRole("button", { name: "Man", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    return page;
  }

  for (const [width, height] of [[280, 653], [320, 568], [360, 740], [390, 844], [430, 932], [568, 320], [640, 360], [844, 390]]) {
    for (const letters of ["ordinary", "double"]) {
      it(`${width}x${height}, ${letters} letters: every word stays in the bar and Need support? is whole`, async () => {
        const page = await open(width, height);
        for (const name of PAGES) {
          await page.evaluate((x) => { location.hash = x; }, name);
          await page.waitForFunction((x) => document.querySelector(".breadcrumb").textContent.endsWith(x), name);
          if (letters === "double" && name === PAGES[0]) await page.evaluate(doubleLetters);
          const { height: tall, wrong } = await page.evaluate(lookAtBar, width);
          assert.deepEqual(wrong, [], name);
          assert.ok(tall <= 66, "the bar keeps its height, so nothing below it moves");
        }
        await page.context().close();
      });
    }
  }

  it("on a tiny screen the bar is left as it was, because the Help page places 000 and Lifeline by it", async () => {
    for (const [width, height, mended] of [[280, 300, false], [300, 320, false], [390, 399, false], [390, 400, true], [400, 320, true]]) {
      const page = await open(width, height);
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".breadcrumb")).overflow), mended ? "hidden" : "visible", `${width}x${height}`);
      await page.context().close();
    }
  });

  it("nothing of the bar lies over a stand-in film right below it", async () => {
    const page = await open(320, 568);
    await page.evaluate(doubleLetters);
    const over = await page.evaluate(() => {
      const bar = document.querySelector(".topbar");
      const film = Object.assign(document.createElement("div"), { id: "stand-in-film", textContent: "STAND-IN, not a real film" });
      film.style.cssText = `position:fixed;left:0;right:0;top:${bar.getBoundingClientRect().bottom}px;height:180px;background:#345;z-index:50`;
      document.body.append(film);
      const box = film.getBoundingClientRect();
      const hits = [];
      for (let x = 2; x < 320; x += 6) for (let y = box.top + 2; y < box.bottom; y += 6) if (bar.contains(document.elementFromPoint(x, y))) hits.push([x, y]);
      return hits;
    });
    assert.deepEqual(over, []);
    await page.context().close();
  });
});
