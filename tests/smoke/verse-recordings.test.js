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

  async function openPage(route, { traditionId = "christianity", tradition = "Christianity", prayer = true, missing = false } = {}) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
      timezoneId: "Australia/Sydney",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const asked = [];
    await page.route("**/audio/phase1/**", (hit) => {
      asked.push(hit.request().url().split("/").pop());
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
