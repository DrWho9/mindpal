import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeRouteHash } from "../../src/qa/page-inventory.js";

/**
 * IN10-1360: with large letters no page is wider than the phone. Made-up person, no network, no film and no sound.
 *   MINDPAL_CHROME=<a Chrome> node --test tests/page-rules/wide-pages.test.mjs
 * A page that is too wide is named together with the things on it that stick out.
 */
const { chromium } = createRequire(import.meta.url)("playwright-core");
const root = new URL("../../", import.meta.url), site = "https://app.example.test", app = `${site}/mindpal/`;
const path = (name) => fileURLToPath(new URL(name, root));
const { cssFile } = JSON.parse(readFileSync(path("scripts/.last-build.json"), "utf8"));
const css = readFileSync(path(`assets/${cssFile}`), "utf8");
const [START, END] = ["/* Wide pages:", "/* End of wide pages */"];
const PAGES = ["Explore", "Settings", "Feelings", "Problem", "Readings", "Focus", "Journal", "Companion"];
let browser, profile;

before(async () => { browser = await chromium.launch({ executablePath: process.env.MINDPAL_CHROME, args: ["--disable-gpu", "--disable-background-networking"] }); });
after(async () => browser?.close());

async function session({ width = 390, letters = 1, styles = css } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block", storageState: profile, reducedMotion: "reduce" });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url()), name = url.pathname.slice("/mindpal/".length) || "index.html";
    if (url.origin !== site || /\.(mp4|webm|mp3)$/.test(name) || !/^[\w./-]+$/.test(name) || name.includes("..")) return route.abort();
    if (name === `assets/${cssFile}`) return route.fulfill({ contentType: "text/css", body: styles });
    return existsSync(path(name)) ? route.fulfill({ path: path(name) }) : route.fulfill({ status: 404 });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => localStorage.setItem("mindpal.ageGateAdult.v1", "1"));
  async function open(name) {
    await page.goto(`${app}?view=${encodeURIComponent(name)}${encodeRouteHash(name)}`);
    await page.waitForFunction(() => document.querySelector("#root")?.innerText.length > 20);
    if (letters !== 1) await page.addStyleTag({ content: `html{font-size:${letters * 100}%!important}` });
    await page.waitForTimeout(300);
  }
  return { page, open, close: () => context.close() };
}
async function madeUpPerson() {
  if (profile) return;
  const s = await session(), p = s.page;
  await s.open("Today");
  await p.locator("#mp-signin-name").fill("QA");
  await p.locator("#mp-signin-user").fill("qa-wide");
  await p.locator("#mp-signin-pass").fill(randomUUID());
  for (const name of ["Create local profile", "No religion / prefer secular", "Continue with a secular space", "40–49", "Man", "Continue"]) await p.getByRole("button", { name, exact: name.length < 9 }).click();
  await p.locator(".today-greeting").waitFor();
  profile = await p.context().storageState();
  await s.close();
}
/** How far the page goes past the screen, and the innermost things that do. */
const past = (page) => page.evaluate(() => {
  const wide = document.documentElement.scrollWidth - innerWidth;
  const out = [...document.querySelectorAll("main, main *, footer *")].filter((one) => one.getBoundingClientRect().right > innerWidth + 1 && one.checkVisibility());
  const name = (one) => `${one.tagName.toLowerCase()}${[...one.classList].map((c) => `.${c}`).join("")}`;
  return { wide, out: out.filter((one) => ![...one.children].some((child) => out.includes(child))).slice(0, 6).map((one) => `${name(one.parentElement)} > ${name(one)} ${Math.round(one.getBoundingClientRect().right)}`) };
});

for (const name of PAGES) test(`${name}: twice as big letters never make it wider than the phone`, async () => {
  await madeUpPerson();
  const bad = [];
  for (const width of [320, 360, 390, 412]) {
    const s = await session({ width, letters: 2 });
    await s.open(name);
    // Everything that can be opened is opened, one after the other.
    for (const fold of await s.page.locator("main .mp-problem-chip, main .mp-hub-acc-toggle, main .mp-fold-head[aria-expanded=false], main summary").all()) {
      if (await fold.isVisible()) await fold.evaluate((one) => one.click());
      const { wide, out } = await past(s.page);
      if (wide > 1) { bad.push({ width, wide, out }); break; }
    }
    const { wide, out } = await past(s.page);
    if (wide > 1) bad.push({ width, wide, out });
    await s.close();
  }
  assert.deepEqual(bad, []);
});

test("with ordinary letters every page looks as it did: nothing is wider, narrower or further along", async () => {
  await madeUpPerson();
  assert.equal(css.split(START).length, 2);
  const without = css.slice(0, css.indexOf(START)) + css.slice(css.indexOf(END) + END.length);
  // The list of names that are coming soon may set "Coming soon" on its own line.
  const places = (page) => page.evaluate(() => [...document.querySelectorAll("main *")].filter((one) => !one.closest(".mp-growth-held")).map((one) => { const box = one.getBoundingClientRect(); return `${one.tagName} ${one.className} ${Math.round(box.left)} ${Math.round(box.width)}`; }));
  for (const name of PAGES) for (const width of [360, 390, 768, 1280]) {
    const seen = [];
    for (const styles of [without, css]) { const s = await session({ width, styles }); await s.open(name); seen.push(await places(s.page)); await s.close(); }
    assert.deepEqual(seen[1], seen[0], `${name} ${width}`);
  }
});
