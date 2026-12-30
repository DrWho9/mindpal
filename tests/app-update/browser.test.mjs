import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/**
 * From an older saved copy to the newest version, in Chrome, with the real service worker. Made-up person, no sound or film.
 * The site is a throwaway copy: "old" and "new" differ in one mark in index.html, as a release differs in its files.
 */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

/** How MindPal looked for a new version up to 30 December 2026: only when the page loads, and it changed at once. */
const BEFORE = `if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/mindpal/sw.js", { scope: "/mindpal/" }).then((reg) => { try { reg.update(); } catch {} }).catch(() => {});
    let refreshed = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshed) return;
      refreshed = true;
      const url = new URL(location.href);
      if (!url.searchParams.has("cb")) { url.searchParams.set("cb", "shell-v8"); location.replace(url.href); return; }
      location.reload();
    });
  });
}
`;

describe("MindPal moves to its newest version by itself", { skip: !(chromium && existsSync(chromePath)) }, () => {
  const now = readFileSync(join(root, "registerSW.js"), "utf8");
  let site, host, browser, context, page, errors, clean;

  before(async () => {
    site = mkdtempSync(join(tmpdir(), "mindpal-update-"));
    const list = readFileSync(join(root, "sw.js"), "utf8");
    // Only what the app itself needs: no film and no recording is copied.
    for (const url of new Set([...list.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]))) cpSync(join(root, url), join(site, url), { recursive: true });
    for (const name of ["sw.js", list.match(/workbox-[a-f0-9]+/)[0] + ".js"]) cpSync(join(root, name), join(site, name));
    clean = { html: readFileSync(join(site, "index.html"), "utf8"), sw: list };
    host = await startMindpalServer(site);
    browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  });
  after(async () => {
    await context?.close();
    await browser?.close();
    await host?.close();
    if (site) rmSync(site, { recursive: true, force: true });
  });
  afterEach(() => assert.deepEqual(errors, []));

  const md5 = (text) => createHash("md5").update(text).digest("hex");
  /** Puts a version on the made-up site, with its own mark and its own list for the service worker. */
  function release(mark, register = now) {
    const html = clean.html.replace("<head>", `<head><meta name="which" content="${mark}">`);
    assert.notEqual(html, clean.html);
    writeFileSync(join(site, "index.html"), html);
    writeFileSync(join(site, "registerSW.js"), register);
    const revision = (sw, url, text) => {
      const next = sw.replace(new RegExp(`(\\{url:"${url.replace(".", "\\.")}",revision:")[a-f0-9]+`, "g"), `$1${md5(text)}`);
      assert.notEqual(next, sw, url);
      return next;
    };
    writeFileSync(join(site, "sw.js"), revision(revision(clean.sw, "index.html", html), "registerSW.js", `${mark}${register}`));
  }
  const which = () => page.locator('meta[name="which"]').getAttribute("content");
  const loads = () => page.evaluate(() => performance.getEntriesByType("navigation")[0].type + performance.timeOrigin);
  /** The page as it is when the phone shows something else, and when MindPal is back in front. */
  const front = (on) => page.evaluate((shown) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => !shown });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (shown ? "visible" : "hidden") });
    document.dispatchEvent(new Event("visibilitychange"));
  }, on);
  /** Longer than a minute since the last look, without waiting for it. */
  const later = () => page.evaluate(() => { const at = Date.now.bind(Date); Date.now = () => at() + 120000; });
  const newestIsIn = async () => {
    await page.waitForFunction(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/mindpal/");
      const text = await (await caches.match("/mindpal/index.html", { ignoreSearch: true }))?.text();
      return !reg.installing && !reg.waiting && text?.includes('content="new"');
    }, null, { timeout: 20000 });
    await page.waitForTimeout(300);
  };
  const becomes = (mark) => page.waitForFunction((want) => document.querySelector('meta[name="which"]')?.content === want, mark, { timeout: 20000 });
  const words = () => page.locator('[data-w="words"]');

  /** A phone that already has the old version saved, signed in as a made-up person, on Today. */
  async function phoneWithOld(register) {
    await context?.close();
    release("old", register);
    context = await browser.newContext({ viewport: { width: 390, height: 740 }, isMobile: true, hasTouch: true, serviceWorkers: "allow", timezoneId: "Asia/Makassar" });
    page = await context.newPage();
    page.setDefaultTimeout(10000);
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => { try { localStorage.setItem("mindpal.ageGateAdult.v1", "1"); } catch { /* private mode */ } });
    await page.goto(`${host.origin}#Today`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.waitForTimeout(500);
    await page.reload();
    await page.locator("#mp-signin-name").fill("QA");
    await page.locator("#mp-signin-user").fill("qa-update");
    await page.locator("#mp-signin-pass").fill("made up ".repeat(2));
    await page.getByRole("button", { name: "Create local profile" }).click();
    await page.getByRole("button", { name: /No religion \/ prefer secular/i }).click();
    await page.getByRole("button", { name: /Continue with a secular space/i }).click();
    await page.getByRole("button", { name: "40–49", exact: true }).click();
    await page.getByRole("button", { name: "Man", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await words().waitFor({ state: "visible" });
    assert.equal(await which(), "old");
  }
  /** MindPal goes to the back, a release comes out, MindPal comes back and fetches it. */
  async function releaseWhileAway() {
    await front(false);
    release("new");
    await later();
    await front(true);
  }

  it("a phone on the version of 29 December gets the new one the next time MindPal opens", async () => {
    await phoneWithOld(BEFORE);
    release("new");
    await page.goto(`${host.origin}?opened=again#Today`);
    await becomes("new");
    await words().waitFor({ state: "visible" });
  });

  it("brought back from the background, it fetches the new version and changes with nobody pressing anything", async () => {
    await phoneWithOld();
    await releaseWhileAway();
    await becomes("new");
    await words().waitFor({ state: "visible" });
    const at = await loads();
    await page.waitForTimeout(1500);
    assert.equal(await loads(), at, "it changes once and doesn't go on loading");
  });

  it("wins, a photo-less draft and the sign-in are the same after the change", async () => {
    await phoneWithOld();
    await words().fill("Swam before breakfast");
    await page.locator('[data-w="save"]').click();
    await page.locator('[data-w="saved"]:not([hidden])').waitFor();
    const kept = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
    const before = await kept();
    await releaseWhileAway();
    await becomes("new");
    await words().waitFor({ state: "visible" });
    assert.equal(await kept(), before);
    await page.locator('[data-w="days"]').click();
    await page.getByText("Swam before breakfast").first().waitFor();
  });

  it("half-typed words keep the old version until they're gone, and are never lost", async () => {
    await phoneWithOld();
    await words().pressSequentially("A quiet wal");
    await releaseWhileAway();
    await newestIsIn();
    await front(false);
    await front(true);
    await page.waitForTimeout(800);
    assert.equal(await which(), "old");
    assert.equal(await words().inputValue(), "A quiet wal");
    await words().fill("");
    await front(false);
    await front(true);
    await becomes("new");
  });

  it("words half typed in step 4 are still there after another step was opened and a new version came out", async () => {
    await phoneWithOld();
    const step = (n) => page.locator(".mp-individual-growth .mp-step-main").nth(n - 1);
    const box = () => page.locator("#mp-win-growth");
    await step(4).click();
    await box().fill("A quiet wal");
    await step(1).click();
    assert.equal(await box().count(), 0);
    await releaseWhileAway();
    await newestIsIn();
    await front(false);
    await front(true);
    await page.waitForTimeout(800);
    assert.equal(await which(), "old");
    await step(4).click();
    assert.equal(await box().inputValue(), "A quiet wal");
    await box().fill("");
    await front(false);
    await front(true);
    await becomes("new");
  });

  /** What MindPal keeps for this session only stands on another page while Today is open: it holds the new version back until it's gone. */
  for (const [name, page_, put, is, clear] of [
    ["a diary note saved for this session only", "My diary",
      async () => { await page.getByPlaceholder("Start anywhere…").fill("A made-up note"); await page.getByRole("button", { name: "Save note" }).click(); },
      () => page.locator(".note p", { hasText: "A made-up note" }),
      async () => { await page.locator(".note").getByRole("button", { name: "Delete" }).click(); await page.locator("dialog, [role=dialog]").getByRole("button", { name: "Delete note" }).click(); }],
    ["an appointment question saved for this session only", "Appointment Questions",
      async () => { await page.locator("#appointment-question").fill("A made-up question?"); await page.getByRole("button", { name: "Save my question" }).click(); },
      () => page.locator(".health-space article p", { hasText: "A made-up question?" }),
      () => page.getByRole("button", { name: "Remove question" }).click()],
  ]) {
    it(`${name} is still there after a new version came out on Today`, async () => {
      const goTo = (where) => page.evaluate((to) => { location.hash = encodeURIComponent(to); }, where);
      await phoneWithOld();
      await goTo(page_);
      await put();
      await is().waitFor({ state: "visible" });
      await goTo("Today");
      await words().waitFor({ state: "visible" });
      await releaseWhileAway();
      await newestIsIn();
      await front(false);
      await front(true);
      await page.waitForTimeout(800);
      assert.equal(await which(), "old");
      await goTo(page_);
      await is().waitFor({ state: "visible" });
      await clear();
      await is().waitFor({ state: "detached" });
      await goTo("Today");
      await words().waitFor({ state: "visible" });
      await front(false);
      await front(true);
      await becomes("new");
    });
  }

  for (const [name, go] of [
    ["the help page", () => page.locator(".top-help").click()],
    ["the Companion", () => page.evaluate(() => { location.hash = "Companion"; })],
    ["the diary", () => page.evaluate(() => { location.hash = "Journal"; })],
    ["the look back at wins", () => page.locator('[data-w="tonight"]').click()],
  ]) {
    it(`${name} stays open, and the change waits`, async () => {
      await phoneWithOld();
      await go();
      await page.waitForTimeout(400);
      const seen = await page.locator("body").innerText();
      await releaseWhileAway();
      await newestIsIn();
      await front(false);
      await front(true);
      await page.waitForTimeout(800);
      assert.equal(await which(), "old");
      assert.equal(await page.locator("body").innerText(), seen);
      if (name === "the look back at wins") await page.goBack();
      else await page.evaluate(() => { location.hash = "Today"; });
      await words().waitFor({ state: "visible" });
      await front(false);
      await front(true);
      await becomes("new");
    });
  }

  for (const [name, away] of [
    ["Need support? and MindPal's name", async () => {
      await page.locator(".top-help").click();
      await page.waitForTimeout(500);
      await page.locator(".brand:visible").first().click();
    }],
    ["the phone's Back button", () => page.goBack()],
  ]) {
    it(`a win's changed words, not saved, are still there after ${name} and a new version`, async () => {
      await phoneWithOld();
      await words().fill("Made-up walk");
      await page.locator('[data-w="save"]').click();
      await page.locator('[data-w="saved"]:not([hidden])').waitFor();
      const change = () => page.locator("dialog.mp-look").getByRole("button", { name: "Change: Made-up walk" });
      const box = () => page.locator(".mp-look-edit textarea");
      await page.locator('[data-w="tonight"]').click();
      await change().click();
      await box().fill("Made-up half a thought");
      await away();
      await words().waitFor({ state: "visible" });
      await releaseWhileAway();
      await newestIsIn();
      await front(false);
      await front(true);
      await page.waitForTimeout(800);
      assert.equal(await which(), "old");
      await page.locator('[data-w="tonight"]').click();
      await change().click();
      assert.equal(await box().inputValue(), "Made-up half a thought");
      await page.getByRole("button", { name: "Save words" }).click();
      await box().waitFor({ state: "detached" });
      await page.goBack();
      await page.locator("dialog.mp-look").waitFor({ state: "hidden" });
      await front(false);
      await front(true);
      await becomes("new");
    });
  }

  it("the page for somebody under 18 stays open, and the change waits", async () => {
    await context?.close();
    release("old");
    context = await browser.newContext({ viewport: { width: 390, height: 740 }, isMobile: true, hasTouch: true, serviceWorkers: "allow" });
    page = await context.newPage();
    page.setDefaultTimeout(10000);
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${host.origin}#Today`);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.waitForTimeout(500);
    await page.reload();
    await page.getByRole("button", { name: "I’m under 18" }).click();
    const title = page.getByRole("heading", { name: "You can still reach support." });
    await title.waitFor();
    await releaseWhileAway();
    await newestIsIn();
    await front(false);
    await front(true);
    await page.waitForTimeout(800);
    assert.equal(await which(), "old");
    assert.ok(await title.isVisible());
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await front(false);
    await front(true);
    await becomes("new");
  });

  it("a photo being chosen isn't lost: MindPal waits for it", async () => {
    await phoneWithOld();
    const chooser = page.waitForEvent("filechooser");
    await page.locator('[data-w="gallery"]').dispatchEvent("click");
    const list = await chooser;
    await releaseWhileAway();
    await newestIsIn();
    await front(false);
    await front(true);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    await list.setFiles({ name: "made-up.png", mimeType: "image/png", buffer: png });
    await page.locator('[data-w="preview"]:not([hidden])').waitFor();
    await front(false);
    await front(true);
    await page.waitForTimeout(800);
    assert.equal(await which(), "old");
    await page.locator('[data-w="save"]').click();
    await page.locator('[data-w="saved"]:not([hidden])').waitFor();
    await front(false);
    await front(true);
    await becomes("new");
  });

  it("with no network MindPal stays as it was", async () => {
    await phoneWithOld();
    await context.setOffline(true);
    await releaseWhileAway();
    await page.waitForTimeout(800);
    assert.equal(await which(), "old");
    assert.ok(await words().isVisible());
  });
});
