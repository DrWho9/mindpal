import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/** IN10-702: the full-screen wins sheet let a finger through its empty part, so the page behind it opened. Made-up wins only. */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

describe("The full-screen wins sheet", { skip: !(chromium && existsSync(chromePath)) }, () => {
  let host, browser, context, page, errors;

  before(async () => {
    host = await startMindpalServer(root);
    browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  });
  after(async () => {
    await context?.close();
    await browser?.close();
    await host?.close();
  });
  afterEach(() => assert.deepEqual(errors, []));

  const button = (name) => page.getByRole("button", { name, exact: true });
  const sheet = () => page.locator("dialog.mp-look");

  async function open(width, height, letters) {
    await context?.close();
    const phone = width < 700;
    context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", timezoneId: "Australia/Sydney" });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.setFixedTime(new Date("2026-12-27T09:00:00+11:00"));
    await page.addInitScript(() => {
      try {
        localStorage.setItem("mindpal.ageGateAdult.v1", "1");
        localStorage.setItem("mindpal.dailyWins.v1", JSON.stringify({ version: 1, days: { "2026-12-26": [{ id: "a", text: "Made-up tea", at: "2026-12-26T08:00:00.000Z" }] } }));
      } catch { /* private mode */ }
    });
    await page.goto(`${host.origin}#Today`, { waitUntil: "domcontentloaded" });
    const adult = page.getByRole("button", { name: /Continue · adult preview/i });
    await adult.or(page.locator("#mp-signin-name")).first().waitFor({ state: "visible" });
    if (await adult.isVisible()) await adult.click();
    await page.locator("#mp-signin-name").fill("QA");
    await page.locator("#mp-signin-user").fill("qa-sheet");
    await page.locator("#mp-signin-pass").fill("made up ".repeat(2));
    await button("Create local profile").click();
    await page.getByRole("button", { name: /No religion \/ prefer secular/i }).click();
    await page.getByRole("button", { name: /Continue with a secular space/i }).click();
    await button("40–49").click();
    await button("Man").click();
    await button("Continue").click();
    if (letters !== 1) await page.addStyleTag({ content: `html{font-size:${letters * 100}%!important}` });
    await page.locator(".mp-wins-before").waitFor({ state: "visible" });
  }
  /** What stands under each place on the screen, 14 by 28: anything that isn't the sheet is behind it. */
  const behind = () => page.evaluate(() => {
    const look = document.querySelector("dialog.mp-look"), found = new Set();
    for (let i = 0; i < 14; i += 1) for (let j = 0; j < 28; j += 1) {
      const at = document.elementFromPoint((innerWidth * (i + 0.5)) / 14, (innerHeight * (j + 0.5)) / 28);
      // Above the sheet is MindPal's own bar. Only Need support? answers there (IN10-772).
      const bar = (innerHeight * (j + 0.5)) / 28 < look.getBoundingClientRect().top && !at?.closest("button:not(.top-help), a, label, textarea, input");
      if (at && !look.contains(at) && !bar) found.add((at.closest("button, a, label, textarea, input") ?? at).textContent.trim().slice(0, 30) || at.tagName);
    }
    return [...found];
  });
  /** The empty places: the sheet itself, with no words or button of it there. */
  const empty = () => page.evaluate(() => {
    const look = document.querySelector("dialog.mp-look"), last = Math.max(...[...look.querySelectorAll("button:not([hidden]), p:not([hidden]), h1, ul")].map((el) => el.getBoundingClientRect().bottom));
    return [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((x) => [0.35, 0.65, 0.97].map((y) => [innerWidth * x, last + (innerHeight - last) * y])).filter(([, y]) => innerHeight - last > 24 && y < innerHeight);
  });
  const state = () => page.evaluate(() => [location.hash, document.querySelector("dialog.mp-look").open, document.querySelector("dialog.mp-look h1").textContent, scrollY, history.length, document.querySelectorAll("dialog[open]").length]);

  for (const [width, height] of [[280, 568], [320, 568], [390, 844], [844, 390], [768, 1024], [1280, 800]]) for (const letters of [1, 2]) {
    it(`at ${width} x ${height}, letters ${letters} times: nothing behind it can be reached, and a press on its empty part does nothing`, async () => {
      await open(width, height, letters);
      let pressed = 0;
      for (const [view, go] of [["Tonight", () => button("Tonight").first().click()], ["Other days", () => button("Other days").first().click()], ["a day", () => page.locator(".mp-wins-before").click()]]) {
        await go();
        await sheet().waitFor({ state: "visible" });
        await page.waitForTimeout(200);
        assert.deepEqual(await behind(), [], view);
        const was = await state();
        for (const [x, y] of await empty()) {
          if (width < 700) await page.touchscreen.tap(x, y);
          else await page.mouse.click(x, y);
          pressed += 1;
        }
        await page.waitForTimeout(150);
        assert.deepEqual(await state(), was, view);
        // Its own buttons still work, and the page behind is as it was.
        await sheet().getByRole("button", { name: "Close", exact: true }).click();
        await sheet().waitFor({ state: "hidden" });
        assert.equal(await page.evaluate(() => location.hash), "#Today");
      }
      if (height > 500 && letters === 1) assert.ok(pressed > 0, "there was no empty part to press");
    });
  }

  it("the small boxes in the middle still let the page round them be pressed, as before", async () => {
    await open(390, 844, 1);
    const [box, solid] = await page.evaluate(() => {
      const small = Object.assign(document.createElement("dialog"), { innerHTML: "<p>small</p>" });
      const look = Object.assign(document.createElement("dialog"), { className: "mp-look" });
      document.body.append(small, look);
      small.show();
      look.show();
      const seen = [small, look].map((el) => getComputedStyle(el).pointerEvents);
      small.remove();
      look.remove();
      return seen;
    });
    assert.deepEqual([box, solid], ["none", "auto"]);
  });
});
