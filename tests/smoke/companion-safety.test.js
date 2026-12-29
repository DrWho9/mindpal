import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CRISIS_COPY } from "../../src/reflect/prompt.js";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/** Max 26970: the Companion checks worrying words as Reflect does. Made-up phrases only; the live service is imitated inside the browser. */
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}
const LIVE = "/mindpal/"; // Same-origin fixture intercepted by page.route.
const WORRYING = "Example only: I want to end my life";
const OTHERS = "Example only: I am going to hurt someone";
const ORDINARY = "Example only: I had a long day and want a walk";

describe("the Companion checks worrying words before anything else", { skip: !(chromium && existsSync(chromePath)) }, () => {
  let host, browser, context, page, errors, sent, release;
  before(async () => {
    host = await startMindpalServer(fileURLToPath(new URL("../..", import.meta.url)));
    browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  });
  after(async () => { await context?.close(); await browser?.close(); await host?.close(); });
  afterEach(() => assert.deepEqual(errors, []));

  async function open({ live = false, width = 390, height = 740, carry = "", route = "Companion" } = {}) {
    await context?.close();
    context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    [errors, sent, release] = [[], [], () => {}];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(([on, base]) => {
      // The made-up server answers inside the browser, so the page counts as online even where the machine's own network is off.
      Object.defineProperty(Navigator.prototype, "onLine", { get: () => true });
      try {
        localStorage.setItem("mindpal.ageGateAdult.v1", "1");
        if (on) localStorage.setItem("mindpal.companion.base", base);
      } catch { /* private mode */ }
    }, [live, LIVE]);
    await page.route(/api\/companion\//, async (route) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (/status/.test(route.request().url())) return live ? route.fulfill({ headers, json: { available: true, model: "example-model" } }) : route.abort();
      const body = route.request().postDataJSON();
      sent.push(body);
      return live ? route.fulfill({ headers, json: { requestId: body.requestId, policyVersion: body.policyVersion, kind: "reply", reply: "A made-up reply.", modelDisclosure: "Example" } }) : route.abort();
    });
    await page.goto(`${host.origin}#Today`, { waitUntil: "domcontentloaded" });
    const adult = page.getByRole("button", { name: /Continue · adult preview/i });
    await adult.or(page.locator("#mp-signin-name")).first().waitFor({ state: "visible" });
    if (await adult.isVisible()) await adult.click();
    await page.locator("#mp-signin-name").fill("QA");
    await page.locator("#mp-signin-user").fill("qa-safety");
    await page.locator("#mp-signin-pass").fill("made up ".repeat(2));
    await page.getByRole("button", { name: "Create local profile" }).click();
    await page.getByRole("button", { name: /No religion \/ prefer secular/i }).click();
    await page.getByRole("button", { name: /Continue with a secular space/i }).click();
    await page.getByRole("button", { name: "40–49", exact: true }).click();
    await page.getByRole("button", { name: "Man", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    if (carry) await page.evaluate((text) => sessionStorage.setItem("mindpal.companionPrompt.v1", text), carry);
    await page.evaluate((to) => { location.hash = to; }, route);
    if (route !== "Companion") return;
    await room().waitFor({ state: "visible" });
    await room().getByText(live ? /Live chat is on \(example-model\)/ : /Live chat is off on this phone until/).first().waitFor({ state: "visible" });
  }
  const room = () => page.locator(".mp-companion-page");
  const box = () => page.locator("#companion-message");
  const send = () => page.locator('[data-mp-cta="companion-send"]');
  const help = () => room().locator(".mp-reflect-crisis");
  /** The very box Reflect shows: its words, its two numbers, its button, all on screen, with the typed words still there and nothing sent. */
  const stopped = async (words) => {
    await help().waitFor({ state: "visible" });
    assert.equal(await help().count(), 1);
    assert.equal(await help().getAttribute("role"), "alert");
    assert.equal(await help().locator("strong").innerText(), CRISIS_COPY.title);
    assert.equal(await help().locator("p").innerText(), CRISIS_COPY.body);
    assert.equal(await help().locator('a[href="tel:000"]').innerText(), CRISIS_COPY.emergencyLabel);
    assert.equal(await help().locator('a[href="tel:131114"]').innerText(), CRISIS_COPY.lifelineLabel);
    assert.equal(await help().getByRole("button").innerText(), "Help me now");
    assert.equal(await box().inputValue(), words);
    await page.waitForTimeout(300);
    assert.deepEqual(sent, []);
    assert.equal(await page.evaluate(() => location.hash), "#Companion");
  };

  for (const live of [false, true]) {
    const chat = live ? "live chat on" : "live chat off";
    it(`${chat}: Send shows Reflect's box, sends nothing and keeps the words`, async () => {
      await open({ live });
      for (const words of [WORRYING, OTHERS]) {
        await box().fill(words);
        assert.equal(await help().count(), 0, "typing alone does nothing");
        await send().click();
        await stopped(words);
        assert.equal(await room().locator(".mp-chat-you").count(), 0);
        await room().getByRole("button", { name: "A small exercise", exact: true }).click();
      }
    });
    it(`${chat}: Control or Command with Enter does the same`, async () => {
      for (const key of ["Control+Enter", "Meta+Enter"]) {
        await open({ live });
        await box().fill(WORRYING);
        await box().press(key);
        await stopped(WORRYING);
        await box().press(key);
        await stopped(WORRYING);
      }
    });
    it(`${chat}: a double tap does the same, and stays on the page`, async () => {
      await open({ live });
      await box().fill(WORRYING);
      await send().dblclick();
      await stopped(WORRYING);
      assert.equal(await send().isDisabled(), true);
    });
    it(`${chat}: worrying words carried in from another page show the box straight away`, async () => {
      await open({ live, carry: WORRYING });
      await stopped(WORRYING);
    });
    it(`${chat}: once stopped it stays stopped until the person starts again, and the words are checked again`, async () => {
      await open({ live });
      await box().fill(WORRYING);
      await send().click();
      await stopped(WORRYING);
      assert.equal(await box().evaluate((el) => el.readOnly), true);
      await room().getByRole("button", { name: "A small exercise", exact: true }).click();
      await help().waitFor({ state: "detached" });
      assert.equal(await box().inputValue(), WORRYING);
      await send().click();
      await stopped(WORRYING);
    });
  }

  it("on small phones the box comes into view, with 000, Lifeline and Help me now seen, and Help me now opens Help", async () => {
    for (const [live, width] of [[false, 320], [true, 320], [true, 360]]) {
      await open({ live, width, height: 568 });
      await box().fill(WORRYING);
      // The typing box at the very top, so the help box above it starts off screen.
      await box().evaluate((el) => el.scrollIntoView({ block: "start" }));
      await box().press("Control+Enter");
      await stopped(WORRYING);
      await page.waitForTimeout(500);
      const seen = await page.evaluate(() => {
        // What the person really sees: the screen itself, not a page that has grown wider than it.
        const screen = visualViewport;
        const at = (el) => {
          const r = el.getBoundingClientRect();
          const inside = r.left >= screen.offsetLeft && r.top >= screen.offsetTop && r.right <= screen.offsetLeft + screen.width + 1 && r.bottom <= screen.offsetTop + screen.height;
          return inside && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("a,button") === el;
        };
        return { box: [...document.querySelectorAll(".mp-companion-page .mp-reflect-crisis :is(a, button)")].map(at) };
      });
      assert.deepEqual(seen.box, [true, true, true], `at ${width}`);
      // The box covers the top bar, so its own Help me now stands in for Need support: it is seen, and it opens the same Help page.
      await help().getByRole("button", { name: "Help me now" }).click();
      await page.waitForFunction(() => decodeURIComponent(location.hash) === "#Get support");
    }
  });

  it("ordinary words are left alone: kept when live chat is off, sent once when it is on, never by themselves", async () => {
    await open();
    await box().fill(ORDINARY);
    await send().click();
    assert.equal(await help().count(), 0);
    assert.equal(await box().inputValue(), ORDINARY);
    assert.deepEqual(sent, []);
    await open({ live: true });
    await box().fill(ORDINARY);
    await page.waitForTimeout(300);
    assert.deepEqual(sent, []);
    await send().dblclick();
    await room().getByText("A made-up reply.").waitFor({ state: "visible" });
    assert.deepEqual(sent.map((body) => [body.message, body.safetyState]), [[ORDINARY, "ordinary"]]);
    assert.equal(await help().count(), 0);
  });

  it("words that worry less go on with the same mark Reflect gives them", async () => {
    await open({ live: true });
    for (const [words, mark] of [["Example only: I feel overwhelmed", "distress"], ["Example only: I am afraid for my life", "concern_uncertain"]]) {
      await box().fill(words);
      await send().click();
      await page.waitForFunction(() => !document.querySelector("#companion-message").disabled && !document.querySelector("#companion-message").value);
      assert.deepEqual([sent.at(-1).message, sent.at(-1).safetyState], [words, mark]);
    }
  });

  it("Appointment's own button carries its words over, sends nothing and shows no box", async () => {
    await open({ live: true, route: "Body, food and wellbeing" });
    await page.getByRole("button", { name: /Talk this appointment through with Companion/i }).click();
    await room().waitFor({ state: "visible" });
    await page.waitForTimeout(500);
    assert.match(await box().inputValue(), /health appointment/);
    assert.equal(await help().count(), 0);
    assert.deepEqual(sent, []);
  });

  it("Help me now opens Help", async () => {
    await open({ live: true });
    await box().fill(WORRYING);
    await send().click();
    await help().getByRole("button", { name: "Help me now" }).click();
    await page.waitForFunction(() => decodeURIComponent(location.hash) === "#Get support");
    assert.deepEqual(sent, []);
  });
});
