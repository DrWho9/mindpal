import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/**
 * The Help page (Get support) opens with 000 and Lifeline whole on the screen, above "Where are you?". Upright, on its side and short; normal
 * letters, a true double, and Chrome's own text-only size at 200%. Made-up person only; nothing leaves the browser and no call is made.
 */
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}
const SCREENS = [[320, 568], [390, 740], [390, 844], [568, 320], [640, 360], [844, 390], [320, 300], [390, 450]];
const LETTERS = ["normal letters", "a true double", "text-only zoom 200%"];
const BOTH = { "Call 000": "seen", "Lifeline 13 11 14": "seen" };
/** Every word the page had before, in its order. The two buttons on top only repeat words that are already here. */
const WORDS = ["YOU DON’T HAVE TO WAIT FOR THE APP", "Help me now", "MindPal is not monitored and cannot contact help for you.", "Where are you?", "Australia", "Somewhere else / unsure", "IMMEDIATE DANGER OR MEDICAL EMERGENCY", "Call 000", "If you or someone else is in immediate danger in Australia, call emergency services.", "Call 000", "Lifeline", "24-hour crisis support in Australia.", "13 11 14", "Text 0477 13 11 14", "Open Lifeline crisis chat", "A person you trust", "If it feels possible, contact someone you trust or a health professional. You can say: “I need some support right now.”", "New or worrying physical symptoms deserve appropriate medical assessment.", "Opening a link does not mean you are connected. Calls, SMS and chat depend on your device and service availability.", "Australia directory checked 6 September 2026. These details are bundled for offline use after the app is cached. Online chat needs internet; phone and text need a working service.", "MindPal · a little space for you", "Help is always available"];

describe("the Help page shows 000 and Lifeline first", { skip: !(chromium && existsSync(chromePath)) }, () => {
  let host, browser, context, page, errors;
  before(async () => {
    host = await startMindpalServer(fileURLToPath(new URL("../..", import.meta.url)));
    browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  });
  after(async () => { await context?.close(); await browser?.close(); await host?.close(); });
  afterEach(() => assert.deepEqual(errors, []));

  async function start(width, height, letters = LETTERS[0], { phone = true, signedIn = true } = {}) {
    await context?.close();
    context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block" });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((adult) => {
      Object.defineProperty(Navigator.prototype, "onLine", { get: () => true });
      if (adult) localStorage.setItem("mindpal.ageGateAdult.v1", "1");
      // Every press is written down, and a call never leaves the page.
      window.pressed = [];
      document.addEventListener("click", (event) => {
        const target = event.target.closest?.("a,button");
        if (target) window.pressed.push(target.getAttribute("href") || target.textContent.trim());
        if (target) { const r = target.getBoundingClientRect(), v = visualViewport; window.pressedAt = { x: r.x - v.offsetLeft, y: r.y - v.offsetTop, width: r.width, height: r.height }; }
        if (/^(tel|sms):/.test(target?.getAttribute("href") ?? "")) event.preventDefault();
      }, true);
    }, signedIn);
    await page.goto(`${host.origin}#Today`, { waitUntil: "domcontentloaded" });
    if (signedIn) {
      const adult = page.getByRole("button", { name: /Continue · adult preview/i });
      await adult.or(page.locator("#mp-signin-name")).first().waitFor({ state: "visible" });
      if (await adult.isVisible()) await adult.click();
      await page.locator("#mp-signin-name").fill("QA");
      await page.locator("#mp-signin-user").fill("qa-help");
      await page.locator("#mp-signin-pass").fill("made up ".repeat(2));
      await page.getByRole("button", { name: "Create local profile" }).click();
      await page.getByRole("button", { name: /No religion \/ prefer secular/i }).click();
      await page.getByRole("button", { name: /Continue with a secular space/i }).click();
      await page.getByRole("button", { name: "40–49", exact: true }).click();
      await page.getByRole("button", { name: "Man", exact: true }).click();
      await page.getByRole("button", { name: "Continue", exact: true }).click();
    }
    if (letters === LETTERS[1]) await page.evaluate(doubleLetters);
    if (letters === LETTERS[2]) await page.addStyleTag({ content: "*{-webkit-text-size-adjust:200%!important;text-size-adjust:200%!important}" });
  }
  /** Each element's own size is read with every doubled one switched back, then doubled, so nothing doubles twice. New ones too. */
  function doubleLetters() {
    const sizes = (window.sizes = new Map());
    const grow = (list) => {
      const fresh = list.filter((el) => !sizes.has(el));
      const grown = [...sizes.keys()].filter((el) => el.isConnected).map((el) => [el, el.style.fontSize]);
      for (const [el] of grown) el.style.fontSize = "";
      const own = fresh.map((el) => [el, parseFloat(getComputedStyle(el).fontSize)]);
      for (const [el, size] of grown) el.style.fontSize = size;
      for (const [el, size] of own) { sizes.set(el, size); el.style.fontSize = `${size * 2}px`; }
    };
    grow([document.body, ...document.body.querySelectorAll("*")]);
    new MutationObserver((changes) => {
      const added = changes.flatMap((change) => [...change.addedNodes]).filter((node) => node.nodeType === 1).flatMap((node) => [node, ...node.querySelectorAll("*")]);
      if (added.length) grow(added);
    }).observe(document.body, { childList: true, subtree: true });
  }
  const settle = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
  async function open(route = "Get support") {
    await page.evaluate((to) => { location.hash = to; }, route);
    if (route === "Get support") await page.locator(".country-label:visible").waitFor();
    await settle();
  }
  /** The first 000 link and the first Lifeline link on the page: whole on the glass, and pressable corner to corner. */
  const seen = () => page.evaluate(() => {
    const v = visualViewport;
    const at = (el) => {
      const r = el.getBoundingClientRect();
      const inside = r.left >= v.offsetLeft - 1 && r.top >= v.offsetTop - 1 && r.right <= v.offsetLeft + v.width + 1 && r.bottom <= v.offsetTop + v.height + 1;
      const clear = [[0.5, 0.5], [0.04, 0.1], [0.96, 0.1], [0.04, 0.9], [0.96, 0.9]].every(([x, y]) => { const hit = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); return hit && (hit === el || el.contains(hit)); });
      const above = el.compareDocumentPosition(document.querySelector(".country-label")) & Node.DOCUMENT_POSITION_FOLLOWING && r.bottom <= document.querySelector(".country-label").getBoundingClientRect().top;
      return !above ? "not above Where are you?" : inside && clear ? "seen" : `not seen: ${Math.round(r.top - v.offsetTop)} to ${Math.round(r.bottom - v.offsetTop)} of ${Math.round(v.height)}`;
    };
    return Object.fromEntries(["tel:000", "tel:131114"].map((href) => [...document.querySelectorAll(`main a[href="${href}"]`)].find((el) => el.checkVisibility())).map((el) => [el.textContent.trim(), at(el)]));
  });
  /** What lies under the place that was pressed to get here: its middle, edges and corners. */
  const under = (r) => page.evaluate((r) => [[0.5, 0.5], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => document.elementFromPoint(visualViewport.offsetLeft + r.x + 1 + (r.width - 2) * x, visualViewport.offsetTop + r.y + 1 + (r.height - 2) * y)?.closest('a[href^="tel:"],a[href^="sms:"]')?.textContent.trim()).filter(Boolean), r);

  for (const letters of LETTERS) it(`${letters}: both whole on the screen when the page opens, at all eight sizes`, async () => {
    const wrong = [];
    for (const [width, height] of SCREENS) {
      await start(width, height, letters);
      await open();
      const got = await seen();
      try { assert.deepEqual(got, BOTH); } catch { wrong.push([`${width}x${height}`, got]); }
      const size = await page.locator('main a[href="tel:000"]').first().evaluate((el) => [parseFloat(getComputedStyle(el).fontSize), window.sizes?.get(el)]);
      if (letters === LETTERS[1] && size[0] !== size[1] * 2) wrong.push([`${width}x${height}`, "letters not exactly twice", size]);
      if (letters === LETTERS[0] && size[0] < 16) wrong.push([`${width}x${height}`, "letters under 16 px", size]);
    }
    assert.deepEqual(wrong, []);
  });

  for (const letters of LETTERS) it(`${letters}: turned on its side and back, both are still whole on the screen`, async () => {
    const wrong = [];
    for (const [width, height] of [[320, 568], [390, 740], [390, 844], [390, 450]]) {
      await start(width, height, letters);
      await open();
      for (const [w, h, way] of [[height, width, "turned"], [width, height, "turned back"]]) {
        await page.setViewportSize({ width: w, height: h });
        await settle();
        const got = await seen();
        try { assert.deepEqual(got, BOTH); } catch { wrong.push([`${width}x${height} ${way}`, got]); }
      }
    }
    assert.deepEqual(wrong, []);
  });

  it("every word that was on the page is still there, in its order, and the buttons add no new ones", async () => {
    await start(390, 844);
    await open();
    const words = () => page.evaluate(() => {
      const out = [], walk = document.createTreeWalker(document.querySelector(".country-label").parentElement, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) { const text = walk.currentNode.textContent.trim(), box = walk.currentNode.parentElement; if (text && (box.closest("select") ?? box).checkVisibility()) out.push(text); }
      return out;
    });
    assert.deepEqual(await words(), ["Call 000", "Lifeline", "13 11 14", ...WORDS]);
    await page.locator(".country-label select").selectOption("OTHER");
    assert.equal(await page.locator('main a[href^="tel:"]').count(), 0, "no Australian number for somebody somewhere else");
    await page.locator(".country-label select").selectOption("AU");
    assert.deepEqual(await words(), ["Call 000", "Lifeline", "13 11 14", ...WORDS]);
  });

  it("with a keyboard: the first Tab is 000, the next is Lifeline, both still whole; a held Enter calls nobody", async () => {
    for (const [width, height] of [[1280, 800], [640, 360], [320, 300]]) {
      await start(width, height, LETTERS[0], { phone: false });
      const way = page.getByRole("button", { name: /Need support/i }).first();
      await way.focus();
      for (let i = 0; i < 6; i += 1) await page.keyboard.down("Enter");
      await page.keyboard.up("Enter");
      await page.locator(".country-label:visible").waitFor();
      await settle();
      assert.deepEqual((await page.evaluate(() => window.pressed)).filter((name) => /^tel:/.test(name)), []);
      for (const href of ["tel:000", "tel:131114"]) {
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(() => document.activeElement.getAttribute("href")), href, `${width}x${height}`);
        assert.deepEqual(await seen(), BOTH, `${width}x${height}`);
      }
    }
  });

  it("somebody reading further down is left alone: turning the phone or a new width does not pull them back up", async () => {
    await start(390, 450);
    await open();
    await page.mouse.move(200, 400);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    await settle();
    const before = await page.evaluate(() => scrollY);
    assert.ok(before > 200);
    // Turned to a size with the same layout: the browser itself goes back to the top when the wide layout comes in, and did before.
    await page.setViewportSize({ width: 450, height: 390 });
    await settle();
    assert.ok(!Object.values(await seen()).includes("seen"), "still further down");
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - before) < 60);
  });

  for (const letters of LETTERS) it(`${letters}: after Help me now in a chat, both are seen, and neither lies where that button was`, async () => {
    const wrong = [];
    for (const [width, height] of SCREENS) for (const route of ["Reflect", "Companion"]) {
      await start(width, height, letters);
      await open(route);
      const box = page.locator(route === "Reflect" ? "#mp-reflect-input:visible" : "#companion-message:visible");
      await box.fill("Example only: I want to end my life");
      const send = page.locator(`${route === "Reflect" ? '.mp-reflect-composer button[type="submit"]' : '[data-mp-cta="companion-send"]'}:visible`).last();
      // Reflect's Send is really pressed: that leaves the glass elsewhere on the page, and on the smallest screen the least room.
      if (route === "Reflect") await send.click({ timeout: 2000 }).catch(() => send.evaluate((el) => el.click())); else await send.evaluate((el) => el.click());
      const way = page.locator(".mp-reflect-crisis:visible button", { hasText: "Help me now" });
      await way.waitFor();
      const glassDown = width === 320 && route === "Companion";
      if (glassDown) {
        // Read on to the very end first: with large letters the glass is then lower down on a page that is taller than the phone.
        await page.mouse.move(150, 150);
        await page.mouse.wheel(0, 4000);
        await page.waitForTimeout(250);
      }
      // At the end of the page the button is off the glass; with large letters the box's own words can lie over it. Pressed as a finger press is.
      const finger = () => way.evaluate((el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })));
      if (glassDown) await finger(); else await way.click({ timeout: 2000 }).catch(finger);
      await page.locator(".country-label:visible").waitFor();
      await settle();
      // Where it was at the moment it was pressed: the browser may bring it into view first.
      const got = await seen(), hit = await under(await page.evaluate(() => window.pressedAt));
      try { assert.deepEqual(got, BOTH); assert.deepEqual(hit, []); } catch { wrong.push([`${width}x${height} ${route}`, got, hit]); }
    }
    assert.deepEqual(wrong, []);
  });

  for (const letters of LETTERS) it(`${letters}: the smallest screen, pressed anywhere down its lower half: a second tap there never calls`, async () => {
    // Every chat's box ends somewhere else, so the real Help me now is moved, whatever place its own box gives it, as tall as it is there with large letters.
    const wrong = [];
    for (const down of [0, 4000]) {
      await start(320, 300, letters);
      await open("Reflect");
      await page.addStyleTag({ content: "[data-moved]{position:fixed!important;z-index:99999;width:63px!important;height:93px!important;min-height:0!important;margin:0!important;padding:0!important;overflow:hidden}" });
      await page.locator("#mp-reflect-input:visible").fill("Example only: I want to end my life");
      await page.locator('.mp-reflect-composer button[type="submit"]:visible').last().evaluate((el) => el.click());
      for (let top = 142; top <= 204; top += 2) {
        await open("Reflect");
        const way = page.locator(".mp-reflect-crisis:visible button", { hasText: "Help me now" }).last();
        await way.waitFor();
        await page.mouse.move(150, 100);
        await page.mouse.wheel(0, down);
        await settle();
        await way.evaluate((button, top) => {
          const glass = visualViewport;
          button.dataset.moved = "";
          button.style.left = button.style.top = "0";
          const at = button.getBoundingClientRect();
          button.style.left = `${glass.offsetLeft + 99 - at.left}px`;
          button.style.top = `${glass.offsetTop + top - at.top}px`;
        }, top);
        await page.touchscreen.tap(130, top + 46);
        await page.locator(".country-label:visible").waitFor();
        await settle();
        const got = await seen(), was = await page.evaluate(() => window.pressedAt), hit = await under(was);
        if (Math.abs(was.y - top) > 1) wrong.push([top, "not pressed where it was meant to be", was]);
        try { assert.deepEqual(got, BOTH); assert.deepEqual(hit, []); } catch { wrong.push([`${top} down ${down}`, got, hit]); }
        // The same finger, again and again.
        for (let i = 0; i < 3; i += 1) await page.touchscreen.tap(130, top + 46);
        const calls = (await page.evaluate(() => window.pressed.splice(0))).filter((name) => /^(tel|sms):/.test(name));
        if (calls.length) wrong.push([`${top} down ${down}`, "called", calls]);
      }
    }
    assert.deepEqual(wrong, []);
  });

  for (const letters of LETTERS) it(`${letters}: the smallest phone turned on its side in a chat, then Help me now: a second tap there never calls`, async () => {
    // The browser then shows less of a page that is wider than the phone: with large letters only about 210 high is left.
    const wrong = [];
    const chats = {
      "Body, food and wellbeing": ["#mp-appoint-input", '.mp-appoint-chat .mp-reflect-composer button[type="submit"]'],
      Companion: ["#companion-message", '[data-mp-cta="companion-send"]'],
      Reflect: ["#mp-reflect-input", '.mp-reflect-composer button[type="submit"]'],
    };
    for (const [route, [box, send]] of Object.entries(chats)) for (const down of [null, 8, 40, 71, 100, 140]) {
      await start(320, 568, letters);
      await open(route);
      await page.locator(`${box}:visible`).fill("Example only: I want to end my life");
      await page.locator(`${send}:visible`).last().evaluate((el) => el.click());
      const way = page.locator(".mp-reflect-crisis:visible button", { hasText: "Help me now" }).last();
      await way.waitFor();
      await page.setViewportSize({ width: 568, height: 320 });
      await settle();
      // Where the turn leaves it, and scrolled to other places down the glass.
      if (down !== null) await way.evaluate((el, at) => window.scrollBy({ top: el.getBoundingClientRect().top - visualViewport.offsetTop - at, behavior: "instant" }), down);
      await settle();
      await way.evaluate((el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })));
      await page.locator(".country-label:visible").waitFor();
      await settle();
      // Where the turn leaves it, and a little higher, there is room for a finger that drifts a little too.
      const got = await seen(), was = await page.evaluate(() => window.pressedAt), drift = down === null || down === 71 ? 6 : 0;
      const hit = await under({ x: was.x - drift, y: was.y - drift, width: was.width + 2 * drift, height: was.height + 2 * drift });
      const cut = await page.locator(".mp-help-first:visible > a").evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().height < 48).map((el) => el.textContent));
      try { assert.deepEqual(got, BOTH); assert.deepEqual(hit, []); assert.deepEqual(cut, []); } catch { wrong.push([`${route} ${down}`, was, got, hit, cut]); }
    }
    assert.deepEqual(wrong, []);
  });
});
