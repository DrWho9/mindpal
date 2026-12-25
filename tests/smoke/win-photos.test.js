import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/** IN10-168 to 171, and no Speak (Max 26828): Win of the day on a phone. Made-up pictures (plain colours) and made-up words only. */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}
const LONG_LINK = `example.test/${"a".repeat(60)}`; // one 73-letter word, like a pasted link

describe("Win of the day on a phone", { skip: !(chromium && existsSync(chromePath)) }, () => {
  let host, browser, context, page, errors;

  before(async () => {
    host = await startMindpalServer(root);
    browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  });
  after(async () => {
    await browser?.close();
    await host?.close();
  });

  async function phone(width = 360, textScale = 1) {
    await context?.close();
    context = await browser.newContext({ viewport: { width, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: "block" });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      try { localStorage.setItem("mindpal.ageGateAdult.v1", "1"); } catch { /* private mode */ }
      // Counts every way a page can start listening.
      window.heard = [];
      for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) window[name] = class { constructor() { window.heard.push(name); } start() { window.heard.push("start"); } stop() {} abort() {} };
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { window.heard.push("getUserMedia"); throw new Error("no"); };
      // How long the phone takes to get a photo ready, set by a test.
      const real = window.createImageBitmap.bind(window);
      window.slowPhoto = 0;
      window.createImageBitmap = async (...all) => { await new Promise((ok) => setTimeout(ok, window.slowPhoto)); return real(...all); };
    });
    await signIn();
    // Bigger text, imitated: MindPal sizes its words from the page's own text size.
    if (textScale !== 1) await page.addStyleTag({ content: `html{font-size:${textScale * 100}%!important}` });
    await w("save").waitFor({ state: "visible" });
  }
  beforeEach(() => phone());
  afterEach(() => assert.deepEqual(errors, []));
  after(() => context?.close());

  /** The same made-up local profile the route smoke test makes. */
  async function signIn() {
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
  }
  const w = (name) => page.locator(`[data-w="${name}"]`);
  const look = () => page.locator("dialog.mp-look");
  const picture = async (colour, side = 60) => ({ name: `${colour}.png`, mimeType: "image/png", buffer: Buffer.from(await page.evaluate(([c, s]) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: s, height: s });
    const pen = canvas.getContext("2d");
    pen.fillStyle = c;
    pen.fillRect(0, 0, s, s);
    return canvas.toDataURL("image/png").split(",")[1];
  }, [colour, side]), "base64") });
  const slow = (ms) => page.evaluate((n) => { window.slowPhoto = n; }, ms);
  /** What is really kept: each win's words and its photo's colour. */
  const kept = () => page.evaluate(async () => {
    const db = await new Promise((ok, no) => { const ask = indexedDB.open("mindpal-daily-win-photos-v1"); ask.onsuccess = () => ok(ask.result); ask.onerror = () => no(ask.error); });
    const all = await new Promise((ok) => { const ask = db.transaction("wins").objectStore("wins").getAll(); ask.onsuccess = () => ok(ask.result); });
    db.close();
    const colour = async (blob) => {
      if (!blob) return null;
      const image = new Image();
      image.src = await new Promise((ok) => { const reader = new FileReader(); reader.onload = () => ok(reader.result); reader.readAsDataURL(blob); });
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
      const pen = canvas.getContext("2d");
      pen.drawImage(image, 0, 0, 1, 1);
      const [r, g, b] = pen.getImageData(0, 0, 1, 1).data;
      return r > 150 ? "red" : b > 150 ? "blue" : g > 90 ? "green" : "none";
    };
    return Promise.all(all.sort((a, b) => a.at - b.at).map(async (win) => [win.text, await colour(win.photo)]));
  });
  const over = () => page.evaluate((width) => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth, window.innerWidth) - width, page.viewportSize().width);
  /** Every named button is wholly inside the width the phone really has. */
  async function inside(...names) {
    const width = page.viewportSize().width;
    for (const name of names) {
      const box = await look().getByRole("button", { name }).first().boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width + 0.5, `${name} is off the edge: ${JSON.stringify(box)} on a ${width} wide phone`);
      assert.ok(box.height >= 44, `${name} is too short to press`);
    }
  }
  const win = async (words, colour) => {
    if (colour) { await w("gallery").setInputFiles(await picture(colour)); await w("preview").waitFor({ state: "visible" }); }
    if (words) await w("words").fill(words);
    await w("save").click();
    await page.waitForFunction(() => /^Saved\./.test(document.querySelector('[data-w="saved"]').textContent));
  };

  describe("no Speak: words are typed", () => {
    for (const width of [320, 360, 390, 412]) {
      it(`has no Speak, no Google notice and no microphone hint at ${width}, and never listens`, async () => {
        await phone(width);
        const before = await over();
        const card = page.locator(".mp-wotd");
        const clean = async (place) => {
          const seen = await place.evaluate((el) => `${el.textContent} ${[...el.querySelectorAll("*")].map((kid) => `${kid.getAttribute("aria-label") ?? ""} ${kid.getAttribute("placeholder") ?? ""} ${kid.title}`).join(" ")}`);
          assert.doesNotMatch(seen, /speak|google|microphone|voice|listening/i);
        };
        await clean(card);
        const buttons = async () => (await card.locator("button:visible").allTextContents()).map((words) => words.trim());
        assert.deepEqual(await buttons(), ["Save", "Tonight", "Other days"]);
        // Every button on the card pressed, a win typed with a photo, then changed.
        await win("Typed by hand", "red");
        await clean(card);
        await w("tonight").click();
        await look().getByText("Typed by hand").waitFor({ state: "visible" });
        await look().getByRole("button", { name: "Change: Typed by hand" }).click();
        await look().getByRole("textbox").fill("Typed by hand, then changed");
        await look().getByRole("button", { name: "Save words" }).click();
        await look().getByText("Typed by hand, then changed").waitFor({ state: "visible" });
        await look().getByRole("button", { name: "Other days" }).click();
        await page.waitForTimeout(150);
        await clean(look());
        await look().getByRole("button", { name: "Close" }).click();
        assert.deepEqual(await kept(), [["Typed by hand, then changed", "red"]]);
        assert.deepEqual(await page.evaluate(() => window.heard), []);
        assert.ok((await over()) <= Math.max(0, before), "the page is too wide");
      });
    }
    it("goes from the words straight to Save by keyboard, and keeps what is typed over a reload", async () => {
      await w("words").fill("Half typed");
      await w("words").press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.dataset.w), "save");
      await page.waitForTimeout(400);
      await page.reload({ waitUntil: "domcontentloaded" });
      await w("save").waitFor({ state: "visible" });
      await page.waitForFunction(() => document.querySelector('[data-w="words"]').value === "Half typed");
      await w("save").click();
      await page.waitForFunction(() => /^Saved\./.test(document.querySelector('[data-w="saved"]').textContent));
      assert.deepEqual(await kept(), [["Half typed", null]]);
    });
  });

  describe("168: a win never loses the photo that was chosen", () => {
    it("waits for the photo chosen last, when one replaces another while Save is waiting", async () => {
      const [red, blue] = [await picture("red"), await picture("blue")];
      await w("words").fill("Walked to the shops");
      await slow(700);
      await w("gallery").setInputFiles(red);
      await w("save").click();
      // The phone's own photo chooser can already be open when Save is pressed, so its answer still arrives.
      await w("camera").evaluate((input, [data, name]) => {
        const files = new DataTransfer();
        files.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type: "image/png" }));
        input.files = files.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }, [blue.buffer.toString("base64"), blue.name]);
      await page.waitForFunction(() => /^Saved\./.test(document.querySelector('[data-w="saved"]').textContent));
      assert.deepEqual(await kept(), [["Walked to the shops", "blue"]]);
      await page.waitForTimeout(900);
      assert.equal(await w("preview").isVisible(), false, "a photo is left in the box for the next win");
    });

    it("locks both photo buttons, Change and Remove while saving, and opens them again after", async () => {
      await w("gallery").setInputFiles(await picture("red"));
      await w("preview").waitFor({ state: "visible" });
      await w("swap").click();
      const locked = () => page.evaluate(() => ["camera", "gallery", "swap", "unpick"].map((name) => document.querySelector(`[data-w="${name}"]`).disabled));
      assert.deepEqual(await locked(), [false, false, false, false]);
      await slow(500);
      await w("gallery").setInputFiles(await picture("blue"));
      await w("save").click();
      assert.deepEqual(await locked(), [true, true, true, true]);
      await page.waitForFunction(() => /^Saved\./.test(document.querySelector('[data-w="saved"]').textContent));
      assert.deepEqual(await locked(), [false, false, false, false]);
      assert.deepEqual(await kept(), [["", "blue"]]);
      await win("The next one", "green");
      assert.deepEqual(await kept(), [["", "blue"], ["The next one", "green"]]);
    });

    it("says so, keeps everything and unlocks when the last photo can't be opened", async () => {
      await w("words").fill("Tea with Sam");
      await slow(300);
      await w("gallery").setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
      await w("save").click();
      await w("bad").waitFor({ state: "visible" });
      assert.match(await w("bad").textContent(), /Nothing is saved yet, because the photo couldn't be opened/);
      assert.deepEqual(await kept(), []);
      assert.equal(await w("words").inputValue(), "Tea with Sam");
      assert.equal(await w("gallery").isDisabled(), false);
      await slow(0);
      await win("", "red");
      assert.deepEqual(await kept(), [["Tea with Sam", "red"]]);
    });
  });

  describe("169: no full-screen view without a picture", () => {
    const fullOpen = () => look().locator(".mp-look-full").isVisible();
    it("after a reload with a photo open, Back never shows an empty screen", async () => {
      await win("Fed the ducks", "red");
      await w("tonight").click();
      await look().getByRole("button", { name: "Fill the screen: Fed the ducks" }).click();
      assert.equal(await fullOpen(), true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await w("tonight").waitFor({ state: "visible" });
      await w("tonight").click();
      await look().getByText("Fed the ducks").waitFor({ state: "visible" });
      let press = 0;
      for (; press < 5 && (await look().isVisible()); press += 1) {
        await page.goBack().catch(() => {});
        await page.waitForTimeout(250);
        assert.equal(await fullOpen(), false, `an empty photo view opened on Back ${press + 1}`);
        if (await look().isVisible()) {
          await look().getByText("Fed the ducks").waitFor({ state: "visible" });
          assert.equal(await look().locator(".mp-look-page").evaluate((el) => el.inert), false, "the list can't be pressed");
        }
      }
      assert.equal(await look().isVisible(), false, "Back never closed Tonight");
      assert.ok(press <= 2, `it took ${press} Backs to leave`);
      assert.equal(await w("save").isVisible(), true);
    });
    it("Forward onto that photo after a reload shows the list, not an empty screen, and the list can be pressed", async () => {
      await win("Fed the ducks", "red");
      await w("tonight").click();
      await look().getByRole("button", { name: "Fill the screen: Fed the ducks" }).click();
      await page.goBack();
      await page.waitForTimeout(150);
      await page.reload({ waitUntil: "domcontentloaded" });
      await w("tonight").click();
      await look().getByText("Fed the ducks").waitFor({ state: "visible" });
      await page.goForward();
      await page.waitForTimeout(250);
      assert.equal(await page.evaluate(() => history.state.mpWins.photo), true, "Forward did not reach the photo's place");
      assert.equal(await fullOpen(), false);
      await look().getByRole("button", { name: "Change: Fed the ducks" }).click({ timeout: 2000 });
      await look().getByRole("button", { name: "Save words" }).waitFor({ state: "visible" });
    });
    it("Close leaves in one press after that same reload, and the photo still opens", async () => {
      await win("Fed the ducks", "red");
      await w("tonight").click();
      await look().getByRole("button", { name: "Fill the screen: Fed the ducks" }).click();
      await page.reload({ waitUntil: "domcontentloaded" });
      await w("tonight").click();
      await look().getByRole("button", { name: "Fill the screen: Fed the ducks" }).click();
      assert.equal(await fullOpen(), true);
      assert.ok(await look().locator(".mp-look-full img").evaluate((img) => img.naturalWidth > 0));
      await page.goBack();
      await page.waitForTimeout(150);
      assert.equal(await fullOpen(), false);
      assert.equal(await look().isVisible(), true);
      await look().getByRole("button", { name: "Close" }).click();
      await page.waitForTimeout(300);
      assert.equal(await look().isVisible(), false);
      assert.equal(await w("save").isVisible(), true);
      assert.deepEqual(await kept(), [["Fed the ducks", "red"]]);
    });
  });

  describe("170: one very long word", () => {
    for (const width of [320, 360, 412]) {
      it(`does not make Today or Tonight wider than a ${width} phone`, async () => {
        await phone(width);
        const before = await over();
        await win(LONG_LINK);
        await page.waitForTimeout(200);
        assert.ok((await over()) <= Math.max(0, before), `Today is ${await over()} too wide`);
        assert.ok(await page.locator("#root").getByText(LONG_LINK).count(), "the link is not on Today");
        for (const spot of await page.locator(".mp-wins-list span").all()) {
          if (!(await spot.isVisible())) continue;
          const box = await spot.boundingBox();
          assert.ok(box.x + box.width <= width, `a win runs off the edge: ${JSON.stringify(box)}`);
        }
        await w("tonight").click();
        await look().getByText(LONG_LINK).waitFor({ state: "visible" });
        await inside("Close", "Tonight", /^Change/);
      });
    }
  });

  describe("171: bigger text", () => {
    for (const [width, scale] of [[320, 1.5], [360, 2], [412, 2], [320, 2]]) {
      it(`keeps Close and Change on a ${width} phone at ${scale * 100} per cent`, async () => {
        await phone(width, scale);
        await win("Walked to the shops and back", "red");
        await w("tonight").click();
        await look().getByText("Walked to the shops and back").waitFor({ state: "visible" });
        const left = await page.evaluate(() => window.scrollY);
        assert.ok(left > 0);
        await inside("Close", "Tonight", "Other days", /^Change/);
        await look().getByRole("button", { name: /^Change/ }).click();
        await inside("Save words", "Go back", "Remove this win");
        await look().getByRole("button", { name: "Go back" }).click();
        await look().getByRole("button", { name: "Close" }).click();
        await page.waitForTimeout(300);
        assert.equal(await look().isVisible(), false);
        // The page behind is where it was left, and still scrolls.
        assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - left) <= 2, "Today jumped");
        assert.equal(await page.evaluate(() => { const was = window.scrollY; window.scrollBy(0, was > 100 ? -80 : 80); return window.scrollY !== was; }), true);
      });
    }
  });
});
