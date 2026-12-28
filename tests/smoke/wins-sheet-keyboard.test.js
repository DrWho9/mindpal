import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/** IN10-715: Tab left the full-screen wins sheet for the hidden page, and from there Escape didn't close it. Made-up wins only. */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

describe("The wins sheet by keyboard", { skip: !(chromium && existsSync(chromePath)) }, () => {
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
  const HELP = "Need support?"; // the one button of MindPal's bar that stays on
  /** Every place Tab stops at, `n` presses of it. */
  async function round(press, n) {
    const found = [];
    for (let i = 0; i < n; i += 1) { await key(press); found.push(await at()); }
    assert.deepEqual(found.filter(([inside, name]) => !inside && name !== HELP), [], `${press} left the sheet`);
    return [...new Set(found.map(([, name]) => name))].sort();
  }
  const buttons = () => page.evaluate(() => [...document.querySelectorAll(".top-help, dialog.mp-look button, dialog.mp-look textarea")]
    .filter((el) => el.getClientRects().length && !el.disabled && !el.closest("[inert]"))
    .map((el) => el.getAttribute("aria-label") || el.textContent.trim().slice(0, 40)).sort());
  /** Every name a screen reader is given. */
  async function heard() {
    const cdp = await context.newCDPSession(page);
    const { nodes } = await cdp.send("Accessibility.getFullAXTree");
    await cdp.detach();
    return nodes.filter((node) => !node.ignored && node.role?.value !== "RootWebArea" && node.name?.value).map((node) => node.name.value);
  }
  /** Those of the page behind. A video there names itself in its own time, so only what always stands there is compared. */
  const behind = (names) => names.filter((name) => /What was the win|Take a photo|Individual Growth/.test(name));
  const gone = async () => { await sheet().waitFor({ state: "hidden" }); await settled(); };
  const free = () => page.evaluate(() => [location.hash, document.querySelectorAll("[inert]").length, document.querySelectorAll("dialog[open]").length]);
  /** The words of one of tonight's wins, half changed. */
  async function halfWritten() {
    await openBy(button("Tonight").first());
    await inSheet("Change: Made-up walk").focus();
    await key("Enter");
    await sheet().locator("textarea").fill(WORDS);
  }
  const kept = () => page.evaluate(() => localStorage.getItem("mindpal.dailyWins.v1"));

  it("Tab and Shift with Tab go round every button of the sheet, and never leave it", async () => {
    await open();
    for (const [view, opener] of OPENERS) {
      await openBy(opener());
      const all = await buttons();
      assert.ok(all.length >= 3, view);
      assert.deepEqual(await round("Tab", all.length * 2 + 1), all, view);
      assert.deepEqual(await round("Shift+Tab", all.length * 2 + 1), all, `${view}, backwards`);
      await key("Escape");
      await gone();
    }
    // With the words of a win open too.
    await halfWritten();
    const all = await buttons();
    assert.ok(all.includes("Words for this win"));
    assert.deepEqual(await round("Tab", all.length * 2 + 1), all);
  });

  it("the button the keyboard is on is in sight, never under the sheet's own top bar", async () => {
    for (const [width, height, letters] of [[1280, 800, 1], [390, 844, 1], [320, 568, 2]]) {
      await open({ width, height, letters, more: 14 });
      await openBy(button("Tonight").first());
      for (const press of ["Tab", "Shift+Tab"]) for (let i = 0; i < 19; i += 1) {
        await key(press);
        assert.equal(await page.evaluate(() => {
          const el = document.activeElement, bar = document.querySelector(".mp-look-top"), b = el.getBoundingClientRect();
          return bar.contains(el) || el.matches(".top-help") || (b.top >= bar.getBoundingClientRect().bottom - 1 && b.bottom <= innerHeight + 1) ? "" : el.getAttribute("aria-label");
        }), "", `${width} x${letters}, ${press} ${i}`);
      }
    }
  });

  it("with no wins at all, Tab stays in the sheet as well", async () => {
    await open({ wins: false });
    await openBy(button("Tonight").first());
    assert.deepEqual(await round("Tab", 9), ["Close", HELP, "Other days", "Tonight"]);
    assert.deepEqual(await round("Shift+Tab", 9), ["Close", HELP, "Other days", "Tonight"]);
  });

  it("a screen reader finds Need support? and nothing else behind the sheet, and everything again once it's closed", async () => {
    await open();
    const before = behind(await heard());
    for (const name of ["What was the win", "Take a photo"]) assert.ok(before.some((one) => one.includes(name)), name);
    for (const [view, opener] of OPENERS) {
      await openBy(opener());
      const names = await heard();
      assert.ok(names.includes("Close"), view);
      assert.deepEqual(behind(names), [], view);
      assert.ok(names.includes(HELP), `${view}: Need support? isn't heard`);
      assert.equal(await sheet().getAttribute("aria-modal"), null, "it tells a screen reader to pass over Need support?");
      await key("Escape");
      await gone();
      assert.deepEqual(await free(), ["#Today", 0, 0]);
    }
    assert.deepEqual(behind(await heard()), before);
  });

  it("Escape closes it from every button and from nowhere, and the keyboard is back on what opened it", async () => {
    await open();
    for (const [view, opener] of OPENERS) {
      await openBy(opener());
      const count = (await buttons()).length;
      await key("Escape");
      await gone();
      for (let stop = -1; stop <= count; stop += 1) {
        await opener().scrollIntoViewIfNeeded();
        await openBy(opener());
        const top = await page.evaluate(() => scrollY);
        if (stop < 0) await page.evaluate(() => document.activeElement.blur());
        for (let i = 0; i < stop; i += 1) await key("Tab");
        await key("Escape");
        await gone();
        assert.ok(await opener().evaluate((el) => el === document.activeElement), `${view}, from stop ${stop}`);
        assert.equal(await page.evaluate(() => scrollY), top, `${view}, the page moved`);
        assert.deepEqual(await free(), ["#Today", 0, 0]);
      }
    }
  });

  it("Escape goes one step, as Back does, and holding it down or pressing it twice never leaves Today", async () => {
    await open();
    await openBy(button("Other days").first());
    await sheet().locator(".mp-look-days button").first().focus();
    await key("Enter");
    await settled();
    assert.match(await sheet().locator("h1").textContent(), /26 December/);
    // Held down: one step only.
    await page.keyboard.down("Escape");
    for (let i = 0; i < 6; i += 1) await page.keyboard.down("Escape");
    await page.keyboard.up("Escape");
    await settled();
    assert.equal(await sheet().locator("h1").textContent(), "Other days");
    assert.ok((await at())[0]);
    await page.evaluate(() => { for (let i = 0; i < 3; i += 1) document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    await gone();
    assert.deepEqual(await free(), ["#Today", 0, 0]);
  });

  it("Close and the phone's Back put the keyboard back too, and a finger's press on Close doesn't move the page", async () => {
    await open({ width: 390, height: 844 });
    for (const [view, opener] of OPENERS) for (const how of ["Close", "Back"]) {
      await opener().scrollIntoViewIfNeeded();
      await opener().tap();
      await sheet().waitFor({ state: "visible" });
      await settled();
      const top = await page.evaluate(() => scrollY);
      if (how === "Close") await inSheet("Close").tap();
      else await page.goBack();
      await gone();
      assert.ok(await opener().evaluate((el) => el === document.activeElement), `${view}, ${how}`);
      assert.equal(await page.evaluate(() => scrollY), top, `${view}, ${how}`);
      assert.deepEqual(await free(), ["#Today", 0, 0]);
    }
  });

  it("half-written words: Escape asks, Escape again goes on writing, and nothing is lost or saved", async () => {
    await open();
    await halfWritten();
    const before = await kept();
    for (const from of [() => {}, () => inSheet("Close").focus(), () => page.evaluate(() => document.activeElement.blur())]) {
      await from();
      await key("Escape");
      await settled();
      assert.deepEqual(await at(), [true, "Go on writing"]);
      assert.deepEqual(await buttons(), ["Go on writing", "Leave without them", HELP]);
      assert.deepEqual(await round("Tab", 5), ["Go on writing", "Leave without them", HELP]);
      assert.ok((await heard()).some((name) => name === "The words you changed aren't saved."));
      await key("Escape");
      await settled();
      assert.deepEqual(await at(), [true, "Words for this win"]);
      assert.equal(await sheet().locator("textarea").inputValue(), WORDS);
    }
    assert.equal(await kept(), before);
    await inSheet("Save words").focus();
    await key("Enter");
    await sheet().getByText(WORDS).waitFor({ state: "visible" });
    // Saved, so it doesn't ask.
    await key("Escape");
    await gone();
    assert.match(await kept(), new RegExp(WORDS));
  });

  it("Leave without them leaves by the same step, and words that weren't changed are never asked about", async () => {
    await open();
    const before = await kept();
    for (const how of ["Escape", "Close"]) {
      await halfWritten();
      if (how === "Escape") await key("Escape");
      else { await inSheet("Close").focus(); await key("Enter"); }
      await inSheet("Leave without them").focus();
      await key("Enter");
      await gone();
      assert.ok(await button("Tonight").first().evaluate((el) => el === document.activeElement), how);
      assert.deepEqual(await free(), ["#Today", 0, 0]);
    }
    assert.equal(await kept(), before);
    await openBy(button("Tonight").first());
    assert.deepEqual(await buttons(), ["Change: Made-up call", "Change: Made-up walk", "Close", HELP, "Other days", "Tonight"]);
    await inSheet("Change: Made-up walk").focus();
    await key("Enter");
    await key("Escape");
    await gone();
  });

  for (const [width, height] of [[280, 568], [320, 568], [390, 844], [844, 390]]) for (const letters of [1, 2]) {
    it(`at ${width} x ${height}, letters ${letters} times: the question is whole and in sight, and a second tap presses nothing`, async () => {
      await open({ width, height, letters });
      await openBy(button("Tonight").first());
      await inSheet("Change: Made-up call").tap();
      await sheet().locator("textarea").fill(WORDS);
      const close = await inSheet("Close").boundingBox(), x = close.x + close.width / 2, y = close.y + close.height / 2;
      const top = await sheet().evaluate((el) => el.scrollTop);
      for (const gap of [60, 300, 700]) {
        await page.touchscreen.tap(x, y);
        await page.waitForTimeout(gap);
        await page.touchscreen.tap(x, y);
        await settled();
        assert.deepEqual(await buttons(), ["Go on writing", "Leave without them", HELP], `${gap}`);
        assert.equal(await sheet().evaluate((el) => el.scrollTop), top, "the sheet moved under the finger");
        // Each of the question's parts is on top at its middle and corners, inside the screen, and at least 44 tall if it can be pressed.
        assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".mp-look-ask p, .mp-look-ask button")].filter((el) => {
          const b = el.getBoundingClientRect(), on = (px, py) => el.contains(document.elementFromPoint(px, py));
          return !(b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && (el.tagName === "P" || b.height >= 44)
            && on(b.left + b.width / 2, b.top + b.height / 2) && on(b.left + 9, b.top + 9) && on(b.right - 9, b.bottom - 9) && el.scrollWidth <= el.clientWidth + 1);
        }).map((el) => el.textContent)), []);
        const sizes = await page.evaluate(() => [".mp-look-ask p", "html"].map((name) => getComputedStyle(document.querySelector(name)).fontSize));
        assert.equal(sizes[0], sizes[1], "the question's words don't grow with the letters");
        await inSheet("Go on writing").tap();
        await settled();
        assert.equal(await sheet().locator("textarea").inputValue(), WORDS);
        assert.equal(await sheet().evaluate((el) => el.scrollTop), top, "the sheet moved under the finger");
      }
    });
  }
});
