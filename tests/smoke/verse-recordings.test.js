import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";

let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

const browserEnabled = Boolean(chromium) && existsSync(chromePath);
const VERSE = ".mp-morning-verse";
const ONE_DAY = new Date("2026-12-29T02:00:00Z"); // Psalm 46:1

/** Ten seconds of silence, so no real recording is needed here. */
function silence() {
  const size = 80000;
  const wav = Buffer.alloc(44 + size, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + size, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(size, 40);
  return wav;
}

describe("recorded verses in the built app", { skip: !browserEnabled }, () => {
  let host;
  let browser;

  before(async () => {
    host = await startMindpalServer(root);
    browser = await chromium.launch({
      executablePath: chromePath,
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    });
  });

  after(async () => {
    await browser?.close();
    await host?.close();
  });

  async function openPage(route, { traditionId = "christianity", tradition = "Christianity", prayer = true, missing = false, wait = 0 } = {}) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
      timezoneId: "Australia/Sydney",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const asked = [];
    await page.route("**/audio/phase1/**", async (hit) => {
      asked.push(hit.request().url().split("/").pop());
      if (wait) await new Promise((done) => setTimeout(done, wait));
      return missing
        ? hit.fulfill({ status: 404, body: "not found" })
        : hit.fulfill({ status: 200, contentType: "audio/mpeg", body: silence() });
    });
    await page.clock.setFixedTime(ONE_DAY);
    await page.addInitScript((prefs) => {
      localStorage.setItem("mindpal.ageGateAdult.v1", "1");
      localStorage.setItem("mindpal.sessionUser.v1", "qa");
      localStorage.setItem("mindpal.localAccounts.v1", JSON.stringify({
        version: 1,
        accounts: [{ username: "qa", passwordSha256: "x", displayName: "QA", createdAt: "2026-01-01T00:00:00Z", preferences: prefs }],
      }));
      window.said = [];
      const voice = {
        getVoices: () => [],
        addEventListener() {},
        removeEventListener() {},
        resume() {},
        cancel() {},
        speak: (piece) => window.said.push(piece.text),
      };
      Object.defineProperty(window, "speechSynthesis", { value: voice, configurable: true });
      window.SpeechSynthesisUtterance = function Piece(text) {
        this.text = text;
      };
    }, { faithStance: "religious", tradition, traditionId, morningVerseEnabled: true, morningPrayerEnabled: prayer, ageBand: "40-49", gender: "man" });
    await page.goto(`${host.origin}#${encodeURIComponent(route)}`, { waitUntil: "domcontentloaded" });
    return {
      page,
      asked,
      said: () => page.evaluate(() => window.said.length),
      play: async (scope) => {
        await page.locator(`${scope} [data-listen-player="Verse"] .mp-listen-play`).first().click();
        await page.waitForTimeout(400);
      },
      close: () => context.close(),
    };
  }

  it("fetches nothing until the tap, then the cut that matches the prayer on the page", async () => {
    for (const [prayer, file] of [[true, "votd-christian-psalm-46-1.mp3"], [false, "votd-christian-psalm-46-1--no-prayer.mp3"]]) {
      const app = await openPage("Readings", { prayer });
      await app.page.locator(VERSE).first().waitFor();
      await app.page.waitForTimeout(400);
      assert.deepEqual(app.asked, []);
      await app.play(VERSE);
      assert.deepEqual([...new Set(app.asked)], [file]);
      assert.equal(await app.said(), 0, "the phone's voice stays quiet");
      await app.close();
    }
  });

  it("the team ritual plays the verse alone", async () => {
    const app = await openPage("Team morning");
    await app.page.getByRole("button", { name: "Skip this breath" }).first().click();
    const verse = app.page.locator(".mp-team-verse").first();
    if (!(await verse.isVisible())) await app.page.getByRole("button", { name: "Go to the verse" }).first().click();
    await verse.waitFor({ state: "visible" });
    await app.play(".mp-team-verse");
    assert.equal(app.asked.length > 0 && app.asked.every((name) => /^votd-.*--verse\.mp3$/.test(name)), true, app.asked.join());
    assert.equal(await app.said(), 0);
    await app.close();
  });

  const player = `${VERSE} [data-listen-player="Verse"]`;

  it("on a slow line, a pause or leaving before the file has come stays silent", async () => {
    for (const missing of [false, true]) for (const wait of [150, 400, 1500]) {
      const paused = await openPage("Readings", { wait, missing });
      const press = paused.page.locator(`${player} .mp-listen-play`).first();
      await press.click();
      await paused.page.waitForTimeout(60);
      await press.click();
      await paused.page.waitForTimeout(wait + 700);
      assert.equal(await paused.said(), 0, `paused, ${wait} ms, missing: ${missing}`);
      assert.equal(await press.getAttribute("aria-label"), "Play");
      await paused.close();

      const left = await openPage("Readings", { wait, missing });
      await left.page.locator(`${player} .mp-listen-play`).first().click();
      await left.page.waitForTimeout(60);
      await left.page.evaluate(() => { location.hash = "Today"; });
      await left.page.waitForTimeout(wait + 700);
      assert.equal(await left.page.locator(VERSE).count(), 0, "the page was really left");
      assert.equal(await left.said(), 0, `left, ${wait} ms, missing: ${missing}`);
      await left.close();
    }
  });

  it("on a slow line, a file that's missing still gets today's voice, once: waited for, started again, or after the bar was moved", async () => {
    for (const how of ["waited for", "started again", "bar moved"]) {
      const app = await openPage("Readings", { wait: 500, missing: true });
      const press = app.page.locator(`${player} .mp-listen-play`).first();
      await press.scrollIntoViewIfNeeded();
      const bar = await app.page.locator(`${player} .mp-listen-track`).first().boundingBox();
      await press.click();
      await app.page.waitForTimeout(60);
      if (how === "started again") for (let n = 0; n < 2; n += 1) { await press.click(); await app.page.waitForTimeout(60); }
      if (how === "bar moved") await app.page.mouse.click(bar.x + bar.width / 3, bar.y + bar.height / 2);
      await app.page.waitForTimeout(1500);
      assert.equal(await app.said(), 1, how);
      await app.close();
    }
  });

  it("on a slow line, started, paused and started again, the recording plays and the phone's voice doesn't", async () => {
    const app = await openPage("Readings", { wait: 400 });
    const press = app.page.locator(`${player} .mp-listen-play`).first();
    for (let n = 0; n < 3; n += 1) { await press.click(); await app.page.waitForTimeout(60); }
    await app.page.waitForTimeout(1200);
    assert.equal(await app.said(), 0);
    assert.equal(await press.getAttribute("aria-label"), "Pause");
    await app.close();
  });

  it("a missing file, or another tradition, gets today's voice", async () => {
    const gone = await openPage("Readings", { missing: true });
    await gone.play(VERSE);
    assert.ok((await gone.said()) > 0);
    await gone.close();
    const other = await openPage("Readings", { traditionId: "islam", tradition: "Islam" });
    await other.play(VERSE);
    assert.deepEqual(other.asked, []);
    assert.ok((await other.said()) > 0);
    await other.close();
  });
});
