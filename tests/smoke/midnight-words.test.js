import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";
import { TODAY_LOOK_ON } from "../../src/today-look/switch.js";

/** Words half typed in step 4's own box, and "Saved" after midnight (IN10-1352 and 1353). Made-up words only; the clock is set by the test. */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

describe("Today keeps half-typed words, and says Saved only on the day it was", { skip: !(chromium && existsSync(chromePath)) }, () => {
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

  const box = () => page.locator("#mp-win-growth");
  const step = (n) => page.locator(".mp-individual-growth .mp-step-main").nth(n - 1);
  const saved = () => page.locator('[data-w="saved"]');
  const own = () => page.locator(".mp-growth-win [role=status]");
  const card = () => page.locator(".mp-wins-winOfDay .mp-wins-count");
  const press = (name) => page.locator(".mp-individual-growth .is-current").getByRole("button", { name, exact: true }).click();
  const settled = () => page.waitForTimeout(250);

  async function today({ at = "2026-12-29T17:00:00+11:00", done = 3 } = {}) {
    await context?.close();
    context = await browser.newContext({ viewport: { width: 390, height: 740 }, isMobile: true, hasTouch: true, serviceWorkers: "block", timezoneId: "Australia/Sydney" });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.install({ time: new Date(at) });
    await page.addInitScript(([day, marks]) => {
      localStorage.setItem("mindpal.ageGateAdult.v1", "1");
      if (!localStorage.getItem("mindpal.individualGrowth.v1")) localStorage.setItem("mindpal.individualGrowth.v1", JSON.stringify({ version: 1, date: day, ...marks }));
    }, [at.slice(0, 10), Object.fromEntries(["settle", "verse", "reading", "win"].slice(0, done).map((id) => [id, "done"]))]);
    await page.goto(`${host.origin}#Today`, { waitUntil: "domcontentloaded" });
    await page.locator("#mp-signin-name").fill("QA");
    await page.locator("#mp-signin-user").fill("qa-midnight");
    await page.locator("#mp-signin-pass").fill(randomUUID());
    for (const name of ["Create local profile", /No religion \/ prefer secular/i, /Continue with a secular space/i]) await page.getByRole("button", { name }).click();
    for (const name of ["40–49", "Man", "Continue"]) await page.getByRole("button", { name, exact: true }).click();
    await page.locator('[data-w="save"]').waitFor({ state: "visible" });
  }
  /** The phone sleeps: its clock goes on and nothing on the page runs until somebody opens it again. */
  async function wake(at) {
    const now = () => page.evaluate(() => Date.now());
    await page.clock.pauseAt(new Date(await now() + 500));
    for (let was = 0; was !== (was = await now());) await page.waitForTimeout(150);
    await page.clock.setSystemTime(new Date(at));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await settled();
  }
  /** Everything the browser keeps for MindPal, as one text. */
  const kept = () => page.evaluate(async () => {
    const all = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise((ok, no) => { const ask = indexedDB.open(name); ask.onsuccess = () => ok(ask.result); ask.onerror = () => no(ask.error); });
      for (const store of db.objectStoreNames) all.push(await new Promise((ok) => { const ask = db.transaction(store).objectStore(store).getAll(); ask.onsuccess = () => ok(JSON.stringify(ask.result)); }));
      db.close();
    }
    return all.join("\n");
  });

  it("words half typed in step 4's own box are still there after another step was opened", async () => {
    await today();
    await step(4).click();
    await box().fill("Half a made-up");
    await step(1).click();
    assert.equal(await box().count(), 0);
    await step(4).click();
    assert.equal(await box().inputValue(), "Half a made-up");
    // Only in the open page's memory. Nothing half typed is written anywhere.
    assert.doesNotMatch(await kept(), /Half a made-up/);
    // Taken out by hand, they stay out.
    await box().fill("");
    await step(1).click();
    await step(4).click();
    assert.equal(await box().inputValue(), "");
  });

  // Without the new look the list of steps doesn't start the new day by itself, so there is no new morning to go through.
  it("after a night the words wait until step 4 is reached again, through every step of the new morning", { skip: !TODAY_LOOK_ON }, async () => {
    await today();
    await step(4).click();
    await box().fill("Half a made-up");
    await wake("2026-12-30T07:10:00+11:00");
    await page.getByRole("button", { name: "Start my morning" }).click();
    await page.clock.runFor(1200);
    for (let n = 1; n <= 3; n += 1) await press("I’m done");
    assert.equal(await step(4).getAttribute("aria-expanded"), "true");
    assert.equal(await box().inputValue(), "Half a made-up");
    assert.doesNotMatch(await kept(), /Half a made-up/);
  });

  it("a win that was saved in step 4 doesn't come back into its box, and an unsaved one does", async () => {
    await today();
    await step(4).click();
    await box().fill("A made-up win");
    await press("Save this win");
    assert.equal(await own().innerText(), "Saved on this device for today.");
    assert.equal(await box().inputValue(), "");
    await step(1).click();
    await step(4).click();
    assert.equal(await box().inputValue(), "");
    await page.locator(".mp-growth-win").getByText("A made-up win").waitFor();
    // No room on the phone: said so, and the words stay, also after another step.
    await box().fill("A second made-up win");
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("full"); }; });
    await press("Save this win");
    assert.match(await own().innerText(), /^Not saved\./);
    await step(1).click();
    await step(4).click();
    assert.equal(await box().inputValue(), "A second made-up win");
  });

  for (const [how, go] of [
    ["a phone that slept", () => wake("2026-12-30T07:10:00+11:00")],
    ["a page that stayed open", () => page.clock.runFor("00:20")],
  ]) {
    it(`after midnight nothing says Saved for today any more: ${how}`, async () => {
      await today({ at: "2026-12-29T23:58:00+11:00" });
      await step(4).click();
      await page.locator('[data-w="words"]').fill("A made-up win");
      await page.locator('[data-w="save"]').click();
      await page.waitForFunction(() => /^Saved\./.test(document.querySelector('[data-w="saved"]').textContent));
      assert.equal(await saved().textContent(), "Saved. That's 1 win today.");
      await box().fill("Another made-up win");
      await press("Save this win");
      // Coming back on the same day changes nothing.
      await wake("2026-12-29T23:59:50+11:00");
      assert.match(await saved().textContent(), /^Saved\. That's 1 win today\.$/);
      assert.equal(await own().innerText(), "Saved on this device for today.");
      const before = await kept();
      await go();
      await settled();
      assert.equal(await saved().textContent(), "");
      assert.equal(await saved().isHidden(), true);
      assert.equal(await own().count(), 0);
      assert.match(await card().innerText(), /Nothing saved yet today/);
      assert.equal((await page.locator(".mp-wins-before").innerText()).trim(), "Yesterday: 2 wins");
      assert.equal(await page.locator(".mp-growth-win").getByText("Nothing saved yet today.").count(), 1);
      assert.equal(await kept(), before, "a new day must write nothing");
    });
  }

  for (const [how, go] of [["slept", () => wake("2026-12-30T07:10:00+11:00")], ["stayed open", () => page.clock.runFor("03:00")]]) {
    it(`step 4's own box does so by itself, when only it was used: ${how}`, async () => {
      await today({ at: "2026-12-29T23:58:00+11:00" });
      await step(4).click();
      await box().fill("A made-up win");
      await press("Save this win");
      await own().waitFor();
      await go();
      await settled();
      assert.equal(await own().count(), 0);
      assert.equal(await page.locator(".mp-growth-win").getByText("Nothing saved yet today.").count(), 1);
    });
  }

  for (const [how, go] of [["slept", () => wake("2026-12-30T07:10:00+11:00")], ["stayed open", () => page.clock.runFor("03:00")]]) {
    it(`yesterday's wins are in no list of today's, also when nothing was just saved: ${how}`, async () => {
      await today({ at: "2026-12-29T23:58:00+11:00" });
      await page.locator('[data-w="words"]').fill("A made-up win");
      await page.locator('[data-w="save"]').click();
      await page.waitForFunction(() => /^Saved\./.test(document.querySelector('[data-w="saved"]').textContent));
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "Sleep", exact: true }).click();
      await step(4).click();
      const lists = page.locator(".mp-wins-growth, .mp-wins-evening");
      await page.locator(".mp-wins-evening li").first().waitFor();
      const seen = () => lists.locator("li").allInnerTexts();
      assert.equal((await seen()).length, 2);
      assert.match((await seen()).join(), /A made-up win.*A made-up win/s);
      await box().fill("Half a made-up");
      // The same evening nothing changes.
      await wake("2026-12-29T23:59:50+11:00");
      assert.equal((await seen()).length, 2);
      const before = await kept();
      await go();
      await settled();
      assert.deepEqual(await seen(), []);
      assert.match(await card().innerText(), /Nothing saved yet today/);
      assert.equal((await page.locator(".mp-wins-before").innerText()).trim(), "Yesterday: 1 win");
      assert.equal(await box().inputValue(), "Half a made-up");
      assert.equal(await kept(), before, "a new day must write nothing");
      // And the day after that one too.
      await box().fill("A win of the next day");
      await press("Save this win");
      await page.waitForFunction(() => document.querySelectorAll(".mp-wins-growth li, .mp-wins-evening li").length === 2);
      await wake("2026-12-31T07:10:00+11:00");
      assert.deepEqual(await seen(), []);
    });
  }

  it("a message that nothing was saved stays over midnight, because it is still true", async () => {
    await today({ at: "2026-12-29T23:58:00+11:00" });
    await step(4).click();
    await box().fill("A made-up win");
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("full"); }; });
    await press("Save this win");
    await wake("2026-12-30T07:10:00+11:00");
    assert.match(await own().innerText(), /^Not saved\./);
    assert.equal(await box().inputValue(), "A made-up win");
  });

  it("a win pressed just before midnight and kept just after it is said to be saved, without a count for today", async () => {
    await today({ at: "2026-12-29T23:58:00+11:00" });
    await page.locator('[data-w="words"]').fill("A made-up win");
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function late(...all) {
        const Before = Date;
        globalThis.Date = class extends Before { constructor(...at) { super(...(at.length ? at : [Before.now() + 180000])); } static now() { return Before.now() + 180000; } };
        return add.apply(this, all);
      };
    });
    await page.locator('[data-w="save"]').click();
    await page.waitForFunction(() => document.querySelector('[data-w="saved"]').textContent);
    await settled();
    assert.equal(await saved().textContent(), "Saved.");
  });

  it("a win saved on the new day says so again", async () => {
    await today({ at: "2026-12-29T23:58:00+11:00" });
    for (const [at, words] of [[null, "A made-up win"], ["2026-12-30T07:10:00+11:00", "A new made-up win"]]) {
      if (at) await wake(at);
      await page.locator('[data-w="words"]').fill(words);
      await page.locator('[data-w="save"]').click();
      await page.waitForFunction(() => document.querySelector('[data-w="saved"]').textContent === "Saved. That's 1 win today.");
    }
  });
});
