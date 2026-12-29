import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/** Yesterday's wins (Max, 27 Dec, 22:10): the next day they looked gone. Made-up words and plain colours only; the clock is set by the test. */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

describe("Yesterday's wins on the front card", { skip: !(chromium && existsSync(chromePath)) }, () => {
  let host, browser, context, page, errors, big;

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

  const w = (name) => page.locator(`[data-w="${name}"]`);
  const line = () => page.locator(".mp-wins-before");
  const count = () => page.locator(".mp-wins-winOfDay .mp-wins-count");
  const look = () => page.locator("dialog.mp-look");
  const clock = (time) => page.clock.setFixedTime(new Date(time));

  async function phone({ at, zone = "Australia/Sydney", width = 390, letters = 1, words = null }) {
    await context?.close();
    context = await browser.newContext({ viewport: { width, height: 740 }, isMobile: true, hasTouch: true, serviceWorkers: "block", timezoneId: zone });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await clock(at);
    big = letters;
    await page.addInitScript((kept) => {
      try {
        localStorage.setItem("mindpal.ageGateAdult.v1", "1");
        if (kept && !localStorage.getItem("mindpal.dailyWins.v1")) localStorage.setItem("mindpal.dailyWins.v1", kept);
      } catch { /* private mode */ }
    }, words && JSON.stringify({ version: 1, days: words }));
    await page.goto(`${host.origin}#Today`, { waitUntil: "domcontentloaded" });
    const adult = page.getByRole("button", { name: /Continue · adult preview/i });
    await adult.or(page.locator("#mp-signin-name")).first().waitFor({ state: "visible" });
    if (await adult.isVisible()) await adult.click();
    await page.locator("#mp-signin-name").fill("QA");
    await page.locator("#mp-signin-user").fill("qa-wins");
    await page.locator("#mp-signin-pass").fill("made up ".repeat(2));
    await page.getByRole("button", { name: "Create local profile" }).click();
    await page.getByRole("button", { name: /No religion \/ prefer secular/i }).click();
    await page.getByRole("button", { name: /Continue with a secular space/i }).click();
    await page.getByRole("button", { name: "40–49", exact: true }).click();
    await page.getByRole("button", { name: "Man", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await letter();
  }
  // Bigger letters, imitated, as in the wins test: MindPal sizes its words from the page's own text size.
  const letter = async () => {
    if (big !== 1) await page.addStyleTag({ content: `html{font-size:${big * 100}%!important}` });
    await w("save").waitFor({ state: "visible" });
  };
  const again = async () => { await page.reload({ waitUntil: "domcontentloaded" }); await letter(); };
  const back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const settled = () => page.waitForTimeout(250);
  async function win(text, colour) {
    if (colour) {
      const src = await page.evaluate((c) => {
        const canvas = Object.assign(document.createElement("canvas"), { width: 60, height: 60 });
        const pen = canvas.getContext("2d");
        pen.fillStyle = c;
        pen.fillRect(0, 0, 60, 60);
        return canvas.toDataURL("image/png").split(",")[1];
      }, colour);
      await w("gallery").setInputFiles({ name: "plain.png", mimeType: "image/png", buffer: Buffer.from(src, "base64") });
      await w("preview").waitFor({ state: "visible" });
    }
    await w("words").fill(text);
    await w("save").click();
    await page.waitForFunction(() => /^Saved\./.test(document.querySelector('[data-w="saved"]').textContent));
  }
  /** Everything kept, as it is kept: both places, untouched. */
  const kept = () => page.evaluate(async () => {
    const db = await new Promise((ok, no) => { const ask = indexedDB.open("mindpal-daily-win-photos-v1"); ask.onsuccess = () => ok(ask.result); ask.onerror = () => no(ask.error); });
    const all = await new Promise((ok) => { const ask = db.transaction("wins").objectStore("wins").getAll(); ask.onsuccess = () => ok(ask.result); });
    db.close();
    return JSON.stringify([localStorage.getItem("mindpal.dailyWins.v1"), all.map((one) => [one.id, one.day, one.clock, one.at, one.text, one.photo?.size ?? 0, one.thumb?.size ?? 0])]);
  });

  // The same made-up evening, by each place's own clock. Bali is three hours behind Sydney in summer and keeps no daylight saving.
  for (const [place, zone, off] of [["Sydney", "Australia/Sydney", "+11:00"], ["Bali", "Asia/Makassar", "+08:00"]]) {
    it(`${place}: wins saved before midnight are named on the card after it, on coming back and on opening again`, async () => {
      await phone({ at: `2026-12-26T23:50:00${off}`, zone });
      await win("Made-up tea", "red");
      await win("Made-up walk");
      await clock(`2026-12-26T23:59:59${off}`);
      await back();
      await settled();
      assert.equal(await count().textContent(), "2 saved today.");
      assert.equal(await line().count(), 0);
      const before = await kept();

      await clock(`2026-12-27T00:00:01${off}`);
      await back();
      await line().waitFor({ state: "visible" });
      assert.equal((await line().textContent()).trim(), "Yesterday: 2 wins");
      assert.match(await count().textContent(), /Nothing saved yet today/);
      assert.equal(await line().locator("img").count(), 1);

      await again();
      await line().waitFor({ state: "visible" });
      assert.equal((await line().textContent()).trim(), "Yesterday: 2 wins");
      await line().click();
      await look().getByText("Made-up tea").waitFor({ state: "visible" });
      await look().getByText("Made-up walk").waitFor({ state: "visible" });
      assert.match(await look().locator("h1").textContent(), /^Saturday,? 26 December$/);
      await look().getByRole("button", { name: "Close" }).click();
      await look().waitFor({ state: "hidden" });
      assert.equal(await kept(), before);
    });
  }

  it("when yesterday has none it names the last day that has some, and opens that day", async () => {
    await phone({ at: "2026-12-27T09:00:00+11:00", words: { "2026-12-20": [{ id: "a", text: "Made-up old", at: "2026-12-20T01:00:00.000Z" }], "2026-12-24": [{ id: "b", text: "Made-up bus", at: "2026-12-24T01:00:00.000Z" }], "2026-12-25": [] } });
    await line().waitFor({ state: "visible" });
    assert.match((await line().textContent()).trim(), /^Thursday,? 24 December: 1 win$/);
    assert.equal(await line().locator("img").count(), 0);
    await line().click();
    await look().getByText("Made-up bus").waitFor({ state: "visible" });
    // The last win of that day removed: the card then names the day before it.
    await look().getByRole("button", { name: /^Change/ }).click();
    await look().getByRole("button", { name: "Remove this win" }).click();
    await look().getByRole("button", { name: "Yes, remove it" }).click();
    await page.waitForFunction(() => !JSON.parse(localStorage.getItem("mindpal.dailyWins.v1")).days["2026-12-24"].length);
    await look().getByRole("button", { name: "Close" }).click();
    await page.waitForFunction(() => /20 December: 1 win/.test(document.querySelector(".mp-wins-before")?.textContent));
  });

  it("old words and new photos on the same day are counted together", async () => {
    await phone({ at: "2026-12-26T18:00:00+11:00", words: { "2026-12-26": [{ id: "a", text: "Made-up words", at: "2026-12-26T02:00:00.000Z" }] } });
    await win("Made-up photo", "blue");
    await clock("2026-12-27T07:00:00+11:00");
    await again();
    await line().waitFor({ state: "visible" });
    assert.equal((await line().textContent()).trim(), "Yesterday: 2 wins");
  });

  it("with no earlier wins it says nothing about them", async () => {
    await phone({ at: "2026-12-27T09:00:00+11:00" });
    await settled();
    assert.equal(await line().count(), 0);
    await win("Made-up first");
    await settled();
    assert.equal(await line().count(), 0);
  });

  it("wins that can't be read are never made to look like none, and stay as they are", async () => {
    await phone({ at: "2026-12-27T09:00:00+11:00" });
    await page.evaluate(() => localStorage.setItem("mindpal.dailyWins.v1", "{broken"));
    await again();
    await page.getByText("Your earlier wins couldn't be opened just now. Nothing has been removed.").waitFor({ state: "visible" });
    assert.equal(await line().count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem("mindpal.dailyWins.v1")), "{broken");
  });

  for (const [width, letters] of [[320, 1], [320, 2], [390, 1], [390, 2]]) {
    it(`fits at ${width} with letters ${letters} times, and the journal's line too`, async () => {
      await phone({ at: "2026-12-26T18:00:00+11:00", width, letters });
      await win("Made-up photo", "green");
      const wide = () => page.evaluate((n) => document.documentElement.scrollWidth - n, width);
      const before = await wide();
      await clock("2026-12-28T07:00:00+11:00");
      await again();
      await line().waitFor({ state: "visible" });
      const box = await line().boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.height >= 48, JSON.stringify(box));
      assert.ok(await line().evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      assert.ok((await wide()) <= Math.max(0, before));
      await page.evaluate(() => { location.hash = "My diary"; });
      const warn = page.locator("#mp-diary-keep");
      await warn.waitFor({ state: "visible" });
      const at = await warn.boundingBox();
      assert.ok(at.x >= 0 && at.x + at.width <= width, JSON.stringify(at));
    });
  }

  it("the journal says before anything is written that a note goes, and stops saying so once the person keeps notes here", async () => {
    await phone({ at: "2026-12-27T09:00:00+11:00" });
    await page.evaluate(() => { location.hash = "My diary"; });
    const box = page.locator("#diary-body"), warn = page.locator("#mp-diary-keep"), save = page.getByRole("button", { name: "Save note" });
    await warn.waitFor({ state: "visible" });
    assert.equal(await box.inputValue(), "");
    assert.equal(await warn.textContent(), "Your notes go when MindPal closes or reloads, even after you press Save note. To keep them, first press Save on this device, near the top of this page.");
    // Said to a screen reader with the writing box, and right above Save.
    assert.equal(await box.getAttribute("aria-describedby"), "mp-diary-keep");
    const gap = (await save.boundingBox()).y - (await warn.boundingBox()).y - (await warn.boundingBox()).height;
    assert.ok(gap >= 0 && gap < 60, `the line is ${gap} from Save`);
    // It is true: a session note is gone after a reload.
    await box.fill("Made-up session note");
    await save.click();
    await page.locator("article.note").getByText("Made-up session note").waitFor({ state: "visible" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await warn.waitFor({ state: "visible" });
    assert.equal(await page.locator("article.note").count(), 0);
    // And a kept one is still there after a reload, once this device is chosen again.
    await page.getByRole("button", { name: "Save on this device" }).click();
    await page.waitForFunction(() => /^Saved notes stay on this browser/.test(document.querySelector("#mp-diary-keep").textContent));
    await box.fill("Made-up kept note");
    await save.click();
    await page.locator("article.note").getByText("Made-up kept note").waitFor({ state: "visible" });
    assert.match(await warn.textContent(), /When you open MindPal again, press Save on this device to see them\.$/);
    await page.reload({ waitUntil: "domcontentloaded" });
    await warn.waitFor({ state: "visible" });
    assert.equal(await page.locator("article.note").count(), 0);
    await page.getByRole("button", { name: "Save on this device" }).click();
    await page.locator("article.note").getByText("Made-up kept note").waitFor({ state: "visible" });
  });
});
