import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/** IN10-685: the journal opens on Session only, so notes somebody had kept on the device looked gone. Made-up notes only. */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

describe("Notes kept on this device", { skip: !(chromium && existsSync(chromePath)) }, () => {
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
  const said = () => page.locator(".mp-kept-notes");
  const notes = () => page.locator("article.note");
  const box = () => page.locator("#diary-body");
  /** What is on the device itself, read without the page. Null when there is no diary store at all. */
  const kept = () => page.evaluate(async () => {
    if (!(await indexedDB.databases()).some((one) => one.name === "mindpal-private-diary-v1")) return null;
    const db = await new Promise((ok) => { const ask = indexedDB.open("mindpal-private-diary-v1"); ask.onsuccess = () => ok(ask.result); });
    const all = await new Promise((ok) => { const ask = db.transaction("entries").objectStore("entries").getAll(); ask.onsuccess = () => ok(ask.result); });
    db.close();
    return JSON.stringify(all);
  });
  async function journal() {
    await page.evaluate(() => { location.hash = "My diary"; });
    await box().waitFor({ state: "visible" });
    if (big !== 1) await page.addStyleTag({ content: `html{font-size:${big * 100}%!important}` });
  }
  const again = async () => { await page.reload({ waitUntil: "domcontentloaded" }); await journal(); };
  const settled = () => page.waitForTimeout(250);
  let big = 1;

  async function phone({ width = 390, letters = 1 } = {}) {
    await context?.close();
    big = letters;
    context = await browser.newContext({ viewport: { width, height: 740 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => { try { localStorage.setItem("mindpal.ageGateAdult.v1", "1"); } catch { /* private mode */ } });
    await page.goto(`${host.origin}#Today`, { waitUntil: "domcontentloaded" });
    const adult = page.getByRole("button", { name: /Continue · adult preview/i });
    await adult.or(page.locator("#mp-signin-name")).first().waitFor({ state: "visible" });
    if (await adult.isVisible()) await adult.click();
    await page.locator("#mp-signin-name").fill("QA");
    await page.locator("#mp-signin-user").fill("qa-journal");
    await page.locator("#mp-signin-pass").fill("made up ".repeat(2));
    await button("Create local profile").click();
    await page.getByRole("button", { name: /No religion \/ prefer secular/i }).click();
    await page.getByRole("button", { name: /Continue with a secular space/i }).click();
    await button("40–49").click();
    await button("Man").click();
    await button("Continue").click();
    await journal();
  }
  /** Real taps in the middle of the button; the second on the same spot, `gap` later. None when it is 0. */
  async function tapTwice(gap) {
    const open = button("Open my kept notes");
    await open.scrollIntoViewIfNeeded();
    const at = await open.boundingBox(), x = at.x + at.width / 2, y = at.y + at.height / 2;
    await page.touchscreen.tap(x, y);
    if (gap) { await page.waitForTimeout(gap); await page.touchscreen.tap(x, y); }
  }
  async function note(words) {
    const count = await notes().count();
    await box().fill(words);
    await button("Save note").click();
    await page.waitForFunction((n) => document.querySelectorAll("article.note").length === n, count + 1);
  }

  it("PROOF, true before IN10-685 too: a kept note is still on the device, letter for letter, while the page shows none", async () => {
    await phone();
    await button("Save on this device").click();
    await note("Made-up first note");
    await note("Made-up second note, with “marks” and ñ");
    const before = await kept();
    assert.match(before, /Made-up first note/);
    await again();
    await settled();
    assert.equal(await notes().count(), 0);
    assert.equal(await kept(), before);
    await button("Save on this device").click();
    await notes().getByText("Made-up second note, with “marks” and ñ").waitFor({ state: "visible" });
    assert.equal(await notes().count(), 2);
    assert.equal(await kept(), before);
  });

  it("it still opens on Session only, says how many notes are kept, and one tap opens them without moving the page", async () => {
    await phone();
    await button("Save on this device").click();
    await note("Made-up kept note");
    await again();
    await said().waitFor({ state: "visible" });
    assert.equal(await said().locator("p").textContent(), "1 note is kept on this device. It hasn’t gone.");
    assert.equal(await page.locator(".storage-choice h3").textContent(), "Here for this session");
    assert.equal(await notes().count(), 0);
    const before = await kept();
    await button("Open my kept notes").scrollIntoViewIfNeeded();
    const top = await page.evaluate(() => scrollY);
    await tapTwice(0);
    await notes().getByText("Made-up kept note").waitFor({ state: "visible" });
    assert.equal(await said().locator("p").textContent(), "What you kept is open now, under Your notes, further down this page.");
    assert.equal(await said().locator("button").count(), 0);
    const now = await page.evaluate(() => scrollY);
    assert.ok(Math.abs(now - top) <= 1, `the page moved under the finger, ${top} to ${now}`);
    assert.equal(await page.locator(".storage-choice h3").textContent(), "Saved on this browser");
    assert.equal(await kept(), before);
    // Session only again: it says so again, with a new note counted.
    await note("Made-up another");
    await button("Session only").click();
    await said().waitFor({ state: "visible" });
    assert.equal(await said().locator("p").textContent(), "2 notes are kept on this device. They haven’t gone.");
  });

  it("a second tap on the same spot, soon or late, presses nothing and changes nothing", async () => {
    for (const [width, letters] of [[320, 1], [320, 2], [390, 1], [390, 2]]) {
      await phone({ width, letters });
      await button("Save on this device").click();
      await note("Made-up kept note");
      const before = await kept();
      for (const gap of [60, 150, 300, 700]) {
        await again();
        await button("Open my kept notes").waitFor({ state: "visible" });
        await page.evaluate(() => { window.hits = []; addEventListener("click", (event) => hits.push(event.target.closest("button, a, input, textarea, label, summary")?.textContent ?? ""), true); });
        await tapTwice(gap);
        await notes().first().waitFor({ state: "visible" });
        assert.deepEqual(await page.evaluate(() => hits), gap ? ["Open my kept notes", ""] : ["Open my kept notes"], `${width} x${letters}, ${gap}`);
        assert.equal(await page.locator(".storage-choice h3").textContent(), "Saved on this browser");
      }
      // The same for every place on the button, edges too: nothing that can be pressed has come under it.
      await again();
      await button("Open my kept notes").scrollIntoViewIfNeeded();
      const at = await button("Open my kept notes").boundingBox();
      await button("Open my kept notes").tap();
      await notes().first().waitFor({ state: "visible" });
      assert.deepEqual(await page.evaluate(({ x, y, width: w, height: h }) => {
        const under = new Set();
        for (let i = 0; i <= 20; i += 1) for (let j = 0; j <= 20; j += 1) under.add(document.elementFromPoint(x + (w * i) / 20, y + (h * j) / 20)?.closest("button, a, input, textarea, label, summary")?.textContent ?? "");
        return [...under];
      }, at), [""], `${width} x${letters}, under the button`);
      assert.equal(await kept(), before);
    }
  });

  it("a key goes to the list, and the first note is in sight", async () => {
    await phone();
    await button("Save on this device").click();
    await note("Made-up kept note");
    await again();
    await button("Open my kept notes").focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement.id === "mp-your-notes");
    const at = await page.evaluate(() => { const box = (name) => document.querySelector(name).getBoundingClientRect(); return [box("#mp-your-notes").top, box("article.note").top, innerHeight]; });
    assert.ok(at[0] >= 60 && at[1] < at[2] - 90, at.join());
  });

  it("with nothing kept it says nothing, and looking makes no diary store", async () => {
    await phone();
    await settled();
    assert.equal(await said().count(), 0);
    assert.equal(await kept(), null);
    await note("Made-up session note");
    await again();
    await settled();
    assert.equal(await said().count(), 0);
    assert.equal(await kept(), null);
  });

  it("the last kept note deleted: it no longer says there are any", async () => {
    await phone();
    await button("Save on this device").click();
    await note("Made-up only note");
    await button("Delete").click();
    await button("Delete note").click();
    await page.waitForFunction(() => !document.querySelector("article.note"));
    await again();
    await settled();
    assert.equal(await said().count(), 0);
  });

  it("words being written stay in the box, and are not saved, when the kept notes are opened", async () => {
    await phone();
    await button("Save on this device").click();
    await note("Made-up kept note");
    await again();
    await box().fill("Made-up half a thought");
    const before = await kept();
    await button("Open my kept notes").click();
    await notes().first().waitFor({ state: "visible" });
    assert.equal(await box().inputValue(), "Made-up half a thought");
    assert.equal(await kept(), before);
  });

  it("a diary store that can't be opened is never made to look empty", async () => {
    await phone();
    await button("Save on this device").click();
    await note("Made-up kept note");
    await page.addInitScript(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...rest) {
        if (name !== "mindpal-private-diary-v1") return open.call(this, name, ...rest);
        const ask = new EventTarget();
        setTimeout(() => ask.onerror?.(new Event("error")), 0);
        return ask;
      };
    });
    await again();
    await page.getByText("MindPal couldn’t check for notes kept on this device just now. Nothing has been removed.").waitFor({ state: "visible" });
    assert.equal(await button("Open my kept notes").count(), 0);
  });

  for (const [width, letters] of [[320, 1], [320, 2], [390, 1], [390, 2]]) {
    it(`fits at ${width} with letters ${letters} times, and the button can be pressed by a thumb or a key`, async () => {
      await phone({ width, letters });
      const wide = () => page.evaluate((n) => document.documentElement.scrollWidth - n, width);
      const before = await wide();
      await button("Save on this device").click();
      await note("Made-up kept note");
      await again();
      const open = button("Open my kept notes");
      await open.waitFor({ state: "visible" });
      const at = await open.boundingBox();
      assert.ok(at.x >= 0 && at.x + at.width <= width && at.height >= 44, JSON.stringify(at));
      assert.ok(await said().evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      assert.ok((await wide()) <= Math.max(0, before));
      await open.focus();
      await page.keyboard.press("Enter");
      await notes().getByText("Made-up kept note").waitFor({ state: "visible" });
    });
  }
});
