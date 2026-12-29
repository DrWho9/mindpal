import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/** IN10-772: while anything is open, Need support? is in sight at every width, and one press gets there. Made-up person and wins only. */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

describe("Need support? while anything is open", { skip: !(chromium && existsSync(chromePath)) }, () => {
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
  afterEach(() => assert.deepEqual(errors.filter((line) => !/no supported sources|play\(\) request/.test(line)), [])); // this computer has no films

  const button = (name) => page.getByRole("button", { name, exact: true });
  const sheet = () => page.locator("dialog.mp-look");
  const inSheet = (name) => sheet().getByRole("button", { name, exact: true });
  const help = () => page.locator(".top-help");
  const settled = () => page.waitForTimeout(250);
  const WORDS = "Made-up half a thought";
  const SIZES = [[320, 568], [390, 844], [640, 800], [641, 900], [768, 1024], [844, 390], [901, 700], [1024, 768], [1280, 800], [1920, 1080]];
  async function open({ width = 1280, height = 800, letters = 1, wins = true } = {}) {
    await context?.close();
    const phone = width < 900;
    context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", timezoneId: "Australia/Sydney" });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.setFixedTime(new Date("2026-12-27T09:00:00+11:00"));
    await page.addInitScript((some) => {
      try {
        localStorage.setItem("mindpal.ageGateAdult.v1", "1");
        if (some && !localStorage.getItem("mindpal.dailyWins.v1")) localStorage.setItem("mindpal.dailyWins.v1", JSON.stringify({ version: 1, days: {
          "2026-12-26": [{ id: "a", text: "Made-up tea", at: "2026-12-26T08:00:00.000Z" }],
          "2026-12-27": [{ id: "b", text: "Made-up walk", at: "2026-12-26T21:00:00.000Z" }, { id: "c", text: "Made-up call", at: "2026-12-26T21:30:00.000Z" }],
        } }));
      } catch { /* private mode */ }
    }, wins);
    await page.goto(`${host.origin}#Today`, { waitUntil: "domcontentloaded" });
    const adult = page.getByRole("button", { name: /Continue · adult preview/i });
    await adult.or(page.locator("#mp-signin-name")).first().waitFor({ state: "visible" });
    if (await adult.isVisible()) await adult.click();
    await page.locator("#mp-signin-name").fill("QA");
    await page.locator("#mp-signin-user").fill("qa-support");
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

  const goTo = async (route) => {
    await page.evaluate((next) => { location.hash = encodeURIComponent(next); }, route);
    await settled();
  };
  const relationships = async () => {
    await goTo("Focus");
    await page.locator("main button").filter({ hasText: /relationship/i }).first().click();
    await settled();
  };
  /** Everything that can be open, each by its own button. */
  const OPEN = {
    "a small practice": async () => { await goTo("Later"); await page.getByRole("button", { name: /two-minute steady detail/i }).click(); },
    "a film": async () => { await goTo("Explore"); await page.locator("main button").filter({ hasText: "Daily tip" }).first().click(); },
    "a coach": async () => {
      await goTo("Explore");
      await page.locator("main button").filter({ hasText: /coaches & video library/i }).first().click();
      await page.locator(".coach-card").last().click();
    },
    "Look again": async () => { await relationships(); await page.locator(".thought-practice-launch:not(.conversation-launch) button").last().click(); },
    Conversation: async () => { await relationships(); await page.locator(".conversation-launch button").last().click(); },
    "the wins sheet": async () => { await goTo("Today"); await button("Other days").first().click(); },
    "a win being changed": async () => {
      await goTo("Today");
      await button("Tonight").first().click();
      await inSheet("Change: Made-up walk").click();
      await sheet().locator("textarea").fill(WORDS);
    },
    "the question about unsaved words": async () => { await OPEN["a win being changed"](); await inSheet("Close").click(); await button("Go on writing").waitFor({ state: "visible" }); },
  };
  /** Where Need support? is, and whether a finger can press all of it. */
  const see = () => page.evaluate(() => {
    const el = document.querySelector(".top-help"), b = el.getBoundingClientRect(), bar = document.querySelector(".topbar").getBoundingClientRect();
    const box = document.querySelector("dialog[open], .modal"), d = box?.getBoundingClientRect();
    const spots = [0.1, 0.5, 0.9].flatMap((x) => [0.2, 0.5, 0.8].map((y) => document.elementFromPoint(b.left + b.width * x, b.top + b.height * y)));
    return {
      open: !!box, tall: b.height >= 44, words: el.innerText.trim(), inSight: b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight && b.right <= innerWidth,
      onTop: spots.every((hit) => el.contains(hit)), on: !el.closest("[inert]") && getComputedStyle(el).visibility === "visible",
      boxBelowBar: !d || d.top >= bar.bottom - 1, boxWhole: !d || (d.bottom <= innerHeight + 1 && d.right <= innerWidth + 1 && d.left >= -1 && d.height > 150),
    };
  });
  const RIGHT = { open: true, tall: true, words: "Need support?", inSight: true, onTop: true, on: true, boxBelowBar: true, boxWhole: true };

  // On the smallest phone, doubled letters push it off the edge with or without a box: IN10-692 mends the bar itself.
  const barMended = readFileSync(new URL("../../src/patches/styles.css", import.meta.url), "utf8").includes("Need support? always stays whole");
  for (const [width, height] of SIZES) for (const letters of [1, 2]) {
    it(`at ${width} x ${height}, letters ${letters} times: it's in sight, and one press opens Help`, { timeout: 120000, skip: width === 320 && letters === 2 && !barMended && "waits for IN10-692" }, async () => {
      await open({ width, height, letters });
      const wrong = [];
      for (const [what, start] of Object.entries(OPEN)) {
        await start();
        await settled();
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        await settled();
        const now = await see();
        const bad = Object.keys(RIGHT).filter((key) => now[key] !== RIGHT[key]);
        if (bad.length) wrong.push(`${what}: ${bad.join(", ")}`);
        else {
          if (width < 700) await help().tap(); else await help().click();
          await settled();
          const after = await page.evaluate(() => [decodeURIComponent(location.hash), !!document.querySelector("dialog[open], .modal"), document.querySelectorAll("[inert]").length, !!document.querySelector('main a[href="tel:000"]')]);
          if (JSON.stringify(after) !== JSON.stringify(["#Get support", false, 0, true])) wrong.push(`${what}: after the press ${JSON.stringify(after)}`);
        }
        await page.evaluate(() => { location.hash = "Settings"; location.reload(); });
        await page.waitForTimeout(700);
        await help().waitFor({ state: "visible" });
        if (letters !== 1) await page.addStyleTag({ content: `html{font-size:${letters * 100}%!important}` });
      }
      assert.deepEqual(wrong, []);
    });
  }

  it("a key gets there too, and nothing else in the bar or behind the wins sheet can be reached", async () => {
    await open();
    await button("Tonight").first().focus();
    await page.keyboard.press("Enter");
    await sheet().waitFor({ state: "visible" });
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("button, a[href], input, textarea")].filter((el) => !el.closest("[inert], dialog.mp-look")).map((el) => el.innerText.trim())), ["Need support?"]);
    const names = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      names.push(await page.evaluate(() => (document.activeElement.closest(".topbar") ? "bar: " : document.activeElement.closest("dialog") ? "sheet: " : "behind: ") + (document.activeElement.getAttribute("aria-label") ?? document.activeElement.innerText).trim()));
    }
    assert.equal(names.filter((name) => name === "bar: Need support?").length > 1, true, names.join(" | "));
    assert.deepEqual(names.filter((name) => !name.startsWith("sheet: ") && name !== "bar: Need support?"), []);
    const lap = names.slice(names.indexOf("bar: Need support?"));
    assert.equal(lap[1], "sheet: Tonight", "the sheet follows it");
    // The other way round as well.
    await inSheet("Tonight").focus();
    await page.keyboard.press("Shift+Tab");
    assert.equal(await help().evaluate((el) => el === document.activeElement), true);
    await page.keyboard.press("Shift+Tab");
    assert.equal(await page.evaluate(() => !!document.activeElement.closest("dialog.mp-look")), true);
    await help().focus();
    await page.keyboard.press("Enter");
    await settled();
    assert.equal(await page.evaluate(() => decodeURIComponent(location.hash)), "#Get support");
    assert.equal(await sheet().isVisible(), false);
  });

  it("asking for help costs no words: they're still there afterwards", async () => {
    await open();
    await OPEN["a win being changed"]();
    await help().click();
    await settled();
    assert.equal(await page.evaluate(() => decodeURIComponent(location.hash)), "#Get support");
    await goTo("Today");
    await button("Tonight").first().click();
    await inSheet("Change: Made-up walk").click();
    assert.equal(await sheet().locator("textarea").inputValue(), WORDS);
    // Leaving Today any other way still lets them go, as before.
    await goTo("Settings");
    assert.equal(await sheet().isVisible(), false);
    await goTo("Today");
    await button("Tonight").first().click();
    await inSheet("Change: Made-up walk").click();
    assert.equal(await sheet().locator("textarea").inputValue(), "Made-up walk");
  });

  it("the phone's Back from Help brings the wins sheet back, and it can be closed", async () => {
    await open({ width: 390, height: 844 });
    await OPEN["the wins sheet"]();
    await help().tap();
    await settled();
    await page.goBack();
    await settled();
    assert.equal(await sheet().isVisible(), true);
    assert.equal((await see()).onTop, true);
    await inSheet("Close").tap();
    await settled();
    assert.equal(await sheet().isVisible(), false);
    assert.deepEqual(await page.evaluate(() => [location.hash, document.querySelectorAll("[inert]").length]), ["#Today", 0]);
  });

  it("a photo that fills the screen starts below it", async () => {
    await open({ width: 390, height: 844 });
    const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 60; c.height = 90; c.getContext("2d").fillRect(0, 0, 60, 90); return c.toDataURL("image/png").split(",")[1]; });
    await page.locator('[data-w="gallery"]').setInputFiles({ name: "made-up.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await page.locator('[data-w="preview"]').waitFor({ state: "visible" });
    await button("Save").click();
    await page.locator('[data-w="saved"]').waitFor({ state: "visible" });
    await button("Tonight").first().click();
    await sheet().locator(".mp-look-photo").first().click();
    await button("Close photo").waitFor({ state: "visible" });
    const now = await see();
    assert.deepEqual([now.inSight, now.onTop, now.on], [true, true, true]);
    assert.ok(await button("Close photo").evaluate((el) => el.getBoundingClientRect().top >= document.querySelector(".topbar").getBoundingClientRect().bottom - 1));
    await help().tap();
    await settled();
    assert.equal(await page.evaluate(() => decodeURIComponent(location.hash)), "#Get support");
  });

  it("with nothing open, the bar stays in sight on a wide screen when the page is scrolled", async () => {
    await open();
    await page.evaluate(() => scrollTo(0, 700));
    await settled();
    assert.ok(await page.evaluate(() => scrollY > 0));
    assert.ok(await help().evaluate((el) => {
      const box = el.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight && el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }));
  });
});
