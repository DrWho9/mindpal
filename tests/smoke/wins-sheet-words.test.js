import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/** IN10-725 to 727, 769 and 773: one hold of Enter is one press, half-written words are kept, the top buttons can be read, and no name is out of date. Made-up wins only. */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

describe("The wins sheet: one hold, half-written words, top buttons", { skip: !(chromium && existsSync(chromePath)) }, () => {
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
  const inSheet = (name) => sheet().getByRole("button", { name, exact: true });
  const key = (name) => page.keyboard.press(name);
  const settled = () => page.waitForTimeout(200);
  const WORDS = "Made-up half a thought";
  const OPENERS = [["Tonight", () => button("Tonight").first()], ["Other days", () => button("Other days").first()], ["a day", () => page.locator(".mp-wins-before")]];

  async function open({ width = 1280, height = 800, letters = 1, wins = true, more = 0 } = {}) {
    await context?.close();
    const phone = width < 900;
    context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", timezoneId: "Australia/Sydney" });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.setFixedTime(new Date("2026-12-27T09:00:00+11:00"));
    await page.addInitScript(([some, extra]) => {
      try {
        localStorage.setItem("mindpal.ageGateAdult.v1", "1");
        if (some && !localStorage.getItem("mindpal.dailyWins.v1")) localStorage.setItem("mindpal.dailyWins.v1", JSON.stringify({ version: 1, days: {
          "2026-12-26": [{ id: "a", text: "Made-up tea", at: "2026-12-26T08:00:00.000Z" }],
          "2026-12-27": [{ id: "b", text: "Made-up walk", at: "2026-12-26T21:00:00.000Z" }, { id: "c", text: "Made-up call", at: "2026-12-26T21:30:00.000Z" }, ...Array.from({ length: extra }, (_, i) => ({ id: `x${i}`, text: `Made-up ${i}`, at: `2026-12-26T20:${10 + i}:00.000Z` }))],
        } }));
      } catch { /* private mode */ }
    }, [wins, more]);
    await page.goto(`${host.origin}#Today`, { waitUntil: "domcontentloaded" });
    const adult = page.getByRole("button", { name: /Continue · adult preview/i });
    await adult.or(page.locator("#mp-signin-name")).first().waitFor({ state: "visible" });
    if (await adult.isVisible()) await adult.click();
    await page.locator("#mp-signin-name").fill("QA");
    await page.locator("#mp-signin-user").fill("qa-keys");
    await page.locator("#mp-signin-pass").fill("made up ".repeat(2));
    await button("Create local profile").click();
    await page.getByRole("button", { name: /No religion \/ prefer secular/i }).click();
    await page.getByRole("button", { name: /Continue with a secular space/i }).click();
    await button("40–49").click();
    await button("Man").click();
    await button("Continue").click();
    if (letters !== 1) await page.addStyleTag({ content: `html{font-size:${letters * 100}%!important}` });
    await button("Tonight").first().waitFor({ state: "visible" });
    if (wins) await page.locator(".mp-wins-before").waitFor({ state: "visible" });
  }
  async function openBy(opener) {
    await opener.focus();
    await key("Enter");
    await sheet().waitFor({ state: "visible" });
    await settled();
  }
  /** Where the keyboard is: in the sheet or not, and on what. */
  const at = () => page.evaluate(() => {
    const el = document.activeElement;
    return [!!el.closest("dialog.mp-look"), el.getAttribute("aria-label") || el.textContent.trim().slice(0, 40)];
  });
  const box = () => sheet().locator("textarea");
  const kept = () => page.evaluate(() => JSON.stringify([Object.entries(localStorage).sort(), Object.entries(sessionStorage).sort()]));
  const title = () => sheet().locator("h1").textContent();
  /** Enter held down: the first press, then the phone's or computer's own repeats. */
  async function hold(times = 12, first = 120) {
    for (let i = 0; i < times; i += 1) { await page.keyboard.down("Enter"); await page.waitForTimeout(i ? 25 : first); }
    await page.keyboard.up("Enter");
    await settled();
  }
  async function change(name) {
    await inSheet(`Change: ${name}`).focus();
    await key("Enter");
  }

  it("725: Enter held on what opens the sheet opens that and nothing more, the first time and after", async () => {
    await open();
    for (const first of [0, 15, 120, 500]) for (const [view, opener] of OPENERS) {
      await opener().focus();
      const before = await page.evaluate(() => history.length);
      await hold(30, first);
      assert.equal(await title(), { Tonight: "Tonight", "Other days": "Other days", "a day": "Saturday 26 December" }[view], `${first}`);
      assert.ok((await at())[0]);
      assert.ok(await page.evaluate(() => history.length) - before <= 1, view);
      await key("Escape");
      await sheet().waitFor({ state: "hidden" });
      await settled();
    }
  });

  it("725: held on the sheet's own buttons, it is one press too: nothing is typed, closed again or opened again", async () => {
    await open({ more: 40 });
    await openBy(button("Tonight").first());
    await inSheet("Change: Made-up walk").focus();
    await hold();
    assert.equal(await box().inputValue(), "Made-up walk");
    await inSheet("Remove this win").focus();
    await hold();
    assert.deepEqual(await at(), [true, "Keep it"]);
    await key("Enter");
    await box().fill(WORDS);
    await key("Escape");
    await hold();
    assert.equal(await box().inputValue(), WORDS);
    await inSheet("Save words").focus();
    await hold();
    assert.equal((await at())[0], true);
    assert.equal((await sheet().locator(".mp-look-text").allTextContents()).filter((words) => words === WORDS).length, 1);
    assert.equal(await box().count(), 0);
    await inSheet("Close").focus();
    await hold();
    assert.equal(await sheet().evaluate((el) => el.open), false);
    assert.equal(await page.evaluate(() => location.hash), "#Today");
  });

  it("725: on a button that keeps the keyboard, a hold is one press, and the next press counts again", async () => {
    await open();
    await openBy(button("Tonight").first());
    await change("Made-up walk");
    await box().fill("");
    await page.evaluate(() => { window.presses = 0; addEventListener("click", () => { presses += 1; }, true); });
    for (const name of ["Save words", "Tonight"]) {
      await page.evaluate(() => { presses = 0; });
      await inSheet(name).focus();
      await hold();
      assert.deepEqual([await at(), await page.evaluate(() => presses)], [[true, name], 1]);
      await key("Enter");
      assert.equal(await page.evaluate(() => presses), 2);
    }
  });

  it("725: held on Save a copy, it makes one copy", async () => {
    await open();
    await openBy(button("Other days").first());
    let copies = 0;
    page.on("download", () => { copies += 1; });
    await inSheet("Save a copy").focus();
    await hold(30);
    await page.waitForTimeout(500);
    assert.equal(copies, 1);
    // The next press is a new one.
    await inSheet("Save a copy").focus();
    await key("Enter");
    await page.waitForTimeout(500);
    assert.equal(copies, 2);
  });

  it("725: held inside the words it still makes new lines, and nothing changes in the rest of MindPal", async () => {
    await open();
    await openBy(button("Tonight").first());
    await change("Made-up walk");
    await box().press("End");
    await hold(4);
    assert.equal(await box().inputValue(), "Made-up walk\n\n\n\n");
    await key("Escape");
    await inSheet("Leave without them").click();
    await sheet().waitFor({ state: "hidden" });
    await settled();
    await page.locator("#mp-win-winOfDay").focus();
    await hold(4);
    assert.equal(await page.locator("#mp-win-winOfDay").inputValue(), "\n\n\n\n");
  });

  it("726: Back, Tonight and Other days keep half-written words, for each win, and nothing new is kept on the phone", async () => {
    await open({ width: 390, height: 844 });
    const before = await kept();
    for (const [way, leave] of [["Back", () => page.goBack()], ["Other days", () => inSheet("Other days").tap()]]) {
      await button("Tonight").first().tap();
      await sheet().waitFor({ state: "visible" });
      await settled();
      await inSheet("Change: Made-up walk").tap();
      await box().fill(`${WORDS}, ${way}`);
      await inSheet("Change: Made-up call").tap();
      await box().last().fill("Another half");
      await leave();
      await settled();
      if (way === "Back") await button("Tonight").first().tap();
      else await inSheet("Tonight").tap();
      await settled();
      // The win itself still shows the words that are saved.
      assert.deepEqual(await sheet().locator(".mp-look-text").allTextContents(), ["Made-up walk", "Made-up call"]);
      await inSheet("Change: Made-up walk").tap();
      assert.equal(await box().inputValue(), `${WORDS}, ${way}`);
      await inSheet("Change: Made-up call").tap();
      assert.equal(await box().last().inputValue(), "Another half");
      await page.goBack();
      await sheet().waitFor({ state: "hidden" });
      await settled();
    }
    // The Tonight button, from another day.
    await button("Other days").first().tap();
    await settled();
    await sheet().locator(".mp-look-days button").first().tap();
    await settled();
    await inSheet("Change: Made-up tea").tap();
    await box().fill("Half a tea");
    await inSheet("Tonight").tap();
    await settled();
    await inSheet("Other days").tap();
    await settled();
    await sheet().locator(".mp-look-days button").first().tap();
    await settled();
    await inSheet("Change: Made-up tea").tap();
    assert.equal(await box().inputValue(), "Half a tea");
    assert.equal(await kept(), before);
    assert.deepEqual((await page.evaluate(async () => (await indexedDB.databases()).map((one) => one.name))).filter((name) => /half|word/i.test(name)), []);
  });

  it("726: kept words are gone once they're saved or left behind on purpose, all of them", async () => {
    await open();
    const half = async (words) => { await change("Made-up walk"); await box().fill(words); await inSheet("Other days").click(); await settled(); await inSheet("Tonight").click(); await settled(); };
    await openBy(button("Tonight").first());
    await half("one");
    await change("Made-up walk");
    assert.equal(await box().inputValue(), "one");
    await inSheet("Go back").click();
    await change("Made-up walk");
    assert.equal(await box().inputValue(), "Made-up walk");
    await box().fill("two");
    await change("Made-up call");
    await box().last().fill("two as well");
    await key("Escape");
    await inSheet("Leave without them").click();
    await sheet().waitFor({ state: "hidden" });
    await settled();
    await openBy(button("Tonight").first());
    await change("Made-up walk");
    assert.equal(await box().inputValue(), "Made-up walk");
    await change("Made-up call");
    assert.equal(await box().last().inputValue(), "Made-up call");
    await inSheet("Go back").last().click();
    await inSheet("Go back").click();
    await half("three");
    await change("Made-up walk");
    await inSheet("Save words").click();
    await sheet().getByText("three", { exact: true }).waitFor({ state: "visible" });
    await inSheet("Change: three").or(inSheet("Change: Made-up walk")).click();
    assert.equal(await box().inputValue(), "three");
    // Not changed any more, so nobody is asked.
    await key("Escape");
    await sheet().waitFor({ state: "hidden" });
  });

  it("726: they go when Today is left or MindPal is opened again", async () => {
    await open();
    for (const away of ["page", "reload"]) {
      await openBy(button("Tonight").first());
      await change("Made-up walk");
      await box().fill(WORDS);
      await page.goBack();
      await settled();
      if (away === "page") {
        await page.evaluate(() => { location.hash = "My diary"; });
        await page.locator("#diary-body").waitFor({ state: "visible" });
        await page.evaluate(() => { location.hash = "Today"; });
      } else await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator(".mp-wins-before").waitFor({ state: "visible" });
      await openBy(button("Tonight").first());
      await change("Made-up walk");
      assert.equal(await box().inputValue(), "Made-up walk", away);
      await key("Escape");
      await sheet().waitFor({ state: "hidden" });
      await settled();
    }
  });

  it("769 and 773: once words are saved, Change, Fill the screen and the big photo say the new ones at once, and only then", async () => {
    await open();
    // A win with a photo as well, put straight in MindPal's own store.
    await page.evaluate(async () => {
      const photo = await new Promise((ok) => { Object.assign(document.createElement("canvas"), { width: 4, height: 4 }).toBlob(ok, "image/jpeg"); });
      const db = await new Promise((ok) => { const ask = indexedDB.open("mindpal-daily-win-photos-v1"); ask.onsuccess = () => ok(ask.result); });
      await new Promise((ok) => { const put = db.transaction("wins", "readwrite"); put.objectStore("wins").add({ id: "p", day: "2026-12-27", clock: "8:45 am", at: Date.parse("2026-12-26T21:45:00.000Z"), text: "Made-up photo", photo, thumb: photo }); put.oncomplete = ok; });
      db.close();
    });
    await openBy(button("Tonight").first());
    /** What a screen reader is given for each Change button, in order; or for anything else. */
    const names = async (role = "button", which = /^Change:/) => {
      const cdp = await context.newCDPSession(page);
      const { nodes } = await cdp.send("Accessibility.getFullAXTree");
      await cdp.detach();
      return nodes.filter((node) => !node.ignored && node.role?.value === role && which.test(node.name?.value ?? "")).map((node) => node.name.value);
    };
    assert.deepEqual(await names(), ["Change: Made-up walk", "Change: Made-up call", "Change: Made-up photo"]);
    // Half-written, refused or gone back from: still the words that are saved.
    await change("Made-up walk");
    await box().fill("   ");
    await inSheet("Save words").focus();
    await key("Enter");
    assert.deepEqual(await names(), ["Change: Made-up call", "Change: Made-up photo"]);
    await box().fill(WORDS);
    await inSheet("Go back").focus();
    await key("Enter");
    assert.deepEqual(await at(), [true, "Change: Made-up walk"]);
    // Saved by key: the keyboard is on Change again, and it is heard with the new words.
    for (const words of [WORDS, "Made-up, a second time"]) {
      await key("Enter");
      await box().fill(`  ${words}  `);
      await inSheet("Save words").focus();
      await key("Enter");
      await box().waitFor({ state: "detached" });
      assert.deepEqual(await at(), [true, `Change: ${words}`]);
      assert.deepEqual(await names(), [`Change: ${words}`, "Change: Made-up call", "Change: Made-up photo"]);
    }
    // The photo: its words changed twice, then taken away, when it is named by its time, as when the sheet is drawn.
    const shown = () => names("button", /^Fill the screen:/);
    assert.deepEqual(await shown(), ["Fill the screen: Made-up photo"]);
    let was = "Made-up photo";
    for (const [words, name] of [["Made-up, new words", "Made-up, new words"], ["", "Photo from 8:45 am"], ["Made-up words again", "Made-up words again"]]) {
      await change(was);
      await box().fill("Made-up half");
      assert.deepEqual(await shown(), [`Fill the screen: ${was}`]);
      await box().fill(words);
      await inSheet("Save words").focus();
      await key("Enter");
      await box().waitFor({ state: "detached" });
      assert.deepEqual(await at(), [true, `Change: ${name}`]);
      assert.deepEqual(await shown(), [`Fill the screen: ${name}`]);
      await inSheet(`Fill the screen: ${name}`).focus();
      await key("Enter");
      await inSheet("Close photo").waitFor({ state: "visible" });
      assert.equal(await sheet().locator(".mp-look-full img").getAttribute("alt"), name);
      await key("Escape");
      await settled();
      assert.deepEqual(await at(), [true, `Fill the screen: ${name}`]);
      was = name;
    }
    const now = await names();
    await inSheet("Other days").click();
    await settled();
    await inSheet("Tonight").click();
    await settled();
    assert.deepEqual(await names(), now);
    assert.deepEqual(await shown(), ["Fill the screen: Made-up words again"]);
  });

  /** The words against what is really behind them. */
  const contrast = (el) => el.evaluate((node) => {
    const light = (colour) => { const [r, g, b] = colour.match(/[\d.]+/g).slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    let under = node;
    while (/, 0\)$|transparent/.test(getComputedStyle(under).backgroundColor)) under = under.parentElement;
    const [a, b] = [light(getComputedStyle(node).color), light(getComputedStyle(under).backgroundColor)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    it(`727: at ${width} wide, Tonight, Other days and Close read at 4.5 to 1 as they stand, with a mouse on them, after a tap and by key`, async () => {
      await open({ width, height });
      for (const view of ["Tonight", "Other days"]) {
        await button(view).first().click();
        await sheet().waitFor({ state: "visible" });
        await settled();
        for (const name of ["Tonight", "Other days", "Close"]) {
          const one = inSheet(name);
          await page.mouse.move(5, height - 5);
          assert.ok(await contrast(one) >= 4.5, `${view}, ${name}, as it stands`);
          await one.hover();
          await settled();
          assert.ok(await contrast(one) >= 4.5, `${view}, ${name}, with a mouse on it: ${(await contrast(one)).toFixed(2)}`);
          await one.focus();
          assert.ok(await contrast(one) >= 4.5, `${view}, ${name}, by key`);
        }
        await page.goBack();
        await sheet().waitFor({ state: "hidden" });
        await settled();
      }
    });
  }
});
