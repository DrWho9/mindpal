import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";
import { TODAY_LOOK_ON } from "../../src/today-look/switch.js";

/**
 * With the new look on, one press on the main button brings the person down to the step. On a wide screen and on a
 * phone on its side, Need support? has to stay in sight then, and one press on it has to open 000 and Lifeline.
 * Looks at the app as it is built. Made-up person only. Nothing goes out and no call is pressed.
 * Run: node --test tests/today-look/help-in-sight.test.mjs
 */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

describe("Need support? after the main button", { skip: !(TODAY_LOOK_ON && chromium && existsSync(chromePath)) }, () => {
  let host, browser, person;
  before(async () => {
    host = await startMindpalServer(root);
    browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  });
  after(async () => {
    await browser?.close();
    await host?.close();
  });

  async function open(width, height, letters) {
    const context = await browser.newContext({ viewport: { width, height }, timezoneId: "Australia/Sydney", locale: "en-AU", serviceWorkers: "block", reducedMotion: "reduce", storageState: person });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const wrong = [];
    page.on("pageerror", (error) => wrong.push(error.message));
    await page.route("**/*", (route) => (route.request().url().startsWith("http://127.0.0.1:") ? route.continue() : (wrong.push(route.request().url()), route.abort())));
    await page.clock.setFixedTime(new Date("2026-12-29T09:00:00+11:00"));
    await page.addInitScript(() => localStorage.setItem("mindpal.ageGateAdult.v1", "1"));
    await page.goto(`${host.origin}#Today`);
    if (!person) {
      await page.locator("#mp-signin-name").fill("QA");
      await page.locator("#mp-signin-user").fill("qa-cards");
      await page.locator("#mp-signin-pass").fill("made up ".repeat(2));
      for (const name of ["Create local profile", "No religion / prefer secular", "Continue with a secular space", "40–49", "Man", "Continue"]) {
        await page.getByRole("button", { name, exact: name.length < 9 }).click();
      }
      await page.locator(".mp29-main").waitFor();
      person = await context.storageState();
    }
    if (letters !== 1) await page.addStyleTag({ content: `html{font-size:${letters * 100}%!important}` });
    return { context, page, wrong };
  }

  for (const [width, height] of [[641, 640], [700, 560], [844, 390], [1280, 720]]) for (const letters of [1, 2]) {
    it(`stays in sight at ${width} by ${height}, letters ${letters} times`, async () => {
      const { context, page, wrong } = await open(width, height, letters);
      const help = page.locator(".topbar .top-help");
      await page.locator(".mp29-main").click();
      await page.locator(".mp-individual-growth .mp-step-main:focus").waitFor();
      await page.waitForTimeout(250);
      const seen = await page.evaluate(() => {
        const box = document.querySelector(".topbar .top-help").getBoundingClientRect();
        const bar = document.querySelector(".topbar").getBoundingClientRect();
        const step = document.activeElement.getBoundingClientRect();
        const spots = [0.1, 0.5, 0.9].map((x) => document.elementFromPoint(box.left + box.width * x, box.top + box.height / 2));
        return {
          moved: scrollY > 0,
          whole: box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth,
          onTop: spots.every((hit) => hit?.closest(".top-help")),
          stepUnderBar: step.top >= bar.bottom - 1 && step.top < innerHeight - 44,
        };
      });
      assert.deepEqual(seen, { moved: true, whole: true, onTop: true, stepUnderBar: true });
      // Straight away, while Today's own panels still wait for the second tap.
      await help.click();
      await page.locator(".mp-help-first").waitFor();
      assert.equal(await page.evaluate(() => decodeURIComponent(location.hash)), "#Get support");
      const words = await page.locator(".mp-help-first").innerText();
      assert.match(words, /000/);
      assert.match(words, /Lifeline/);
      assert.deepEqual(wrong, []);
      await context.close();
    });
  }
});
