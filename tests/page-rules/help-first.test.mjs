import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const site = "https://example.test/mindpal/";
const root = new URL("../../", import.meta.url);
let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.MINDPAL_CHROME || undefined,
    args: ["--disable-background-networking", "--disable-dev-shm-usage", "--disable-3d-apis"] });
});
after(async () => browser?.close());

async function launch(width = 1280, hash = "Today") {
  const errors = [];
  const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true,
    reducedMotion: "reduce", locale: "en-AU", timezoneId: "Australia/Sydney", serviceWorkers: "block" });
  await context.route("**/*", async route => {
    const req = route.request();
    if (!req.url().startsWith(site) || req.method() !== "GET" || req.postData()) {
      errors.push("Unexpected network request");
      return route.abort();
    }
    const rel = new URL(req.url()).pathname.slice("/mindpal/".length) || "index.html";
    const path = fileURLToPath(new URL(rel, root));
    if (!existsSync(path)) return route.fulfill({ status: 404, body: "not found" });
    return route.fulfill({ path });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => {
    document.addEventListener("click", e => {
      if (e.target.closest('a[href^="tel:"]')) {
        e.preventDefault();
        throw Error("Unexpected call attempt");
      }
    }, true);
  });
  await page.goto(site + "#" + encodeURIComponent(hash));
  return { page, context, close: async () => { await context.close(); assert.deepEqual(errors, []); } };
}

const byName = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });
async function step(page, name) {
  switch (name) {
    case "welcome":
      await page.locator(".onboarding summary").click();
      await page.locator("#guest-nickname").fill("Sample");
      break;
    case "signin":
      await byName(page, /Continue · adult preview/).click();
      await page.locator("#mp-signin-name").fill("Sample");
      await page.locator("#mp-signin-user").fill("setupfixture");
      await page.locator("#mp-signin-pass").fill(randomUUID());
      break;
    case "faith":
      await byName(page, "Create local profile").click();
      await byName(page, /No religion \/ prefer secular/).click();
      await byName(page, /Continue with a secular space/).waitFor();
      break;
    case "profile":
      await byName(page, /Continue with a secular space/).click();
      await byName(page, "40–49").click();
      await byName(page, "Man").click();
      break;
  }
}
const steps = ["welcome", "signin", "faith", "profile"];

// Made-up local profile only. The throwaway value is generated afresh for each run.
const openers = [".top-help", "footer button", ".help-nav"];
const screen = {
  welcome: ".onboarding", signin: '#mp-signin-name',
  faith: '.mp-signin-page[aria-label="Faith preference"]',
  profile: '.mp-signin-page[aria-label="Age and gender"]',
};
const settled = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));
const fields = page => page.locator("main").evaluate(el => [...el.querySelectorAll("input,button,summary,textarea,select,details")].map(n =>
  [n.tagName, n.id, n.innerText, n.getAttribute("aria-label"), n.getAttribute("aria-pressed"),
    n.getAttribute("aria-checked"), n.disabled, n.checked, n.open, n.value]));
const crisis = page => page.locator(".mp-help-first a").evaluateAll(links => links.map(a => {
  const rect = a.getBoundingClientRect();
  return [a.textContent, a.getAttribute("href"), rect.top >= 0 && rect.bottom <= innerHeight &&
    rect.left >= 0 && rect.right <= innerWidth &&
    [[.5,.5], [.04,.1], [.96,.1], [.04,.9], [.96,.9]].every(([x, y]) =>
      a.contains(document.elementFromPoint(rect.x + rect.width * x, rect.y + rect.height * y)))];
}));
const expected = [["Call 000", "tel:000", true], ["Lifeline 13 11 14", "tel:131114", true]];

// The complete visible Help text and link destinations captured on the original welcome route, deb812bd.
const originalHelp = "d9486a3ccf782f63dac36c587407c67277219561960f9ab388c4cb92d4aa01d9";
async function helpDigest(page) {
  const value = await page.locator("main").evaluate(el => [
    el.innerText.replace(/\s+/g, " ").trim(),
    [...el.querySelectorAll("a")].filter(a => a.checkVisibility()).map(a => a.getAttribute("href")),
  ]);
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

for (const offline of [false, true]) {
  test("all setup steps and help buttons by touch and keyboard, " + (offline ? "mock offline" : "mock online"), async t => {
    const { page, context, close } = await launch(offline ? 390 : 1280);
    try {
      await context.setOffline(offline);
      assert.equal(await page.evaluate(() => navigator.onLine), !offline);
      for (const name of steps) {
        await step(page, name);
        const triggers = name === "welcome" ? [...openers, ".onboarding > .text-button"] : openers;
        for (const trigger of triggers) for (const method of ["tap", "keyboard"]) {
          await t.test([name, trigger, method].join(" "), async () => {
            const hash = await page.evaluate(() => location.hash);
            const before = await fields(page);
            const storage = await page.evaluate(() => [{ ...localStorage }, { ...sessionStorage }]);
            const opener = page.locator(trigger);
            if (trigger === ".help-nav" && await page.locator(".mobile-menu").isVisible()) {
              if (!await opener.isVisible()) await page.locator(".mobile-menu").click();
            }
            assert.ok(await opener.isVisible(), trigger + " is available");
            if (method === "tap") await opener.tap();
            else { await opener.focus(); await page.keyboard.press("Enter"); }
            await page.waitForURL("**/#Get%20support");
            await settled(page);
            const links = await crisis(page);
            const words = await helpDigest(page);
            const setupVisible = await page.locator(screen[name]).isVisible();
            const otherGatedControls = name === "welcome" ? 0 : await page.locator(
              ".sidebar nav:visible, .sidebar-bottom > :not(.help-nav):visible, .bottom-tabs:visible, .mp-signin-page :visible"
            ).count();
            const whileOpen = await page.evaluate(() => [{ ...localStorage }, { ...sessionStorage }]);
            await page.goBack();
            await page.waitForFunction(h => location.hash === h, hash);
            await page.locator(screen[name]).waitFor();
            await settled(page);
            assert.deepEqual(links, expected);
            assert.equal(words, originalHelp);
            assert.equal(setupVisible, false);
            assert.equal(otherGatedControls, 0);
            assert.deepEqual(whileOpen, storage);
            assert.deepEqual(await fields(page), before);
          });
        }
      }
    } finally { await close(); }
  });
}

test("direct Help is public, the diary is still gated, and normal setup still completes", async () => {
  const { page, close } = await launch(390, "Get support");
  try {
    await page.locator(".mp-help-first").waitFor();
    assert.deepEqual(await crisis(page), expected);
    assert.equal(await helpDigest(page), originalHelp);
    await page.goto(site + "#Today");
    for (const name of steps) {
      await step(page, name);
      if (name === "welcome") continue;
      await page.goto(site + "#My%20diary");
      await page.locator(screen[name]).waitFor();
      assert.equal(await page.locator("#diary-body").count(), 0);
      assert.equal(await page.locator(".bottom-tabs:visible, .sidebar nav:visible").count(), 0);
      await page.goto(site + "#Get%20support");
      await settled(page);
      const links = await crisis(page);
      const words = await helpDigest(page);
      await page.goBack();
      await page.locator(screen[name]).waitFor();
      assert.deepEqual(links, expected);
      assert.equal(words, originalHelp);
    }
    await byName(page, "Continue").click();
    await page.locator(".today-greeting").waitFor();
    await page.locator(".top-help").tap();
    await page.locator(".mp-help-first").waitFor();
    assert.deepEqual(await crisis(page), expected);
    assert.equal(await helpDigest(page), originalHelp);
    await page.goBack();
    await page.locator(".today-greeting").waitFor();
  } finally { await close(); }
});

test("an under-18 visitor can reach support without entering and return to their step", async () => {
  const { page, close } = await launch(390);
  try {
    await page.locator(".onboarding .button-row .secondary").tap();
    const before = await fields(page);
    await page.locator(".onboarding > .primary").tap();
    await page.locator(".mp-help-first").waitFor();
    await settled(page);
    assert.deepEqual(await crisis(page), expected);
    assert.equal(await helpDigest(page), originalHelp);
    await page.goBack();
    await page.locator(".onboarding > .primary").waitFor();
    assert.deepEqual(await fields(page), before);
    assert.equal(await page.evaluate(() => localStorage.getItem("mindpal.ageGateAdult.v1")), null);
  } finally { await close(); }
});
