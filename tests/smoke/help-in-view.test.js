import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CRISIS_COPY } from "../../src/reflect/prompt.js";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/**
 * IN10-443, 444 and 450: after worrying words the heading, 000, Lifeline and Help me now are all on the screen, and a second tap where
 * Send was hits none of them. Upright and on its side; normal letters, a true double, and Chrome's own text-only size at 200%. Made-up words only; nothing leaves the browser and no call is made.
 */
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}
const LIVE = "/mindpal/"; // Same-origin fixture intercepted by page.route.
const WORRYING = "Example only: I want to end my life";
const PAGES = {
  Companion: { typing: "#companion-message", send: '[data-mp-cta="companion-send"]' },
  Reflect: { typing: "#mp-reflect-input", send: '.mp-reflect-composer button[type="submit"]' },
  "Body, food and wellbeing": { typing: "#mp-appoint-input", send: '.mp-appoint-chat .mp-reflect-composer button[type="submit"]' },
};
const SCREENS = { upright: [[320, 568], [390, 740], [320, 693], [390, 844]], "on its side": [[568, 320], [640, 360], [844, 390], [915, 412], [1000, 480]] };
/** IN10-466: nearly square and tiny, as with a keyboard open. */
const TINY = [[320, 300], [320, 320], [320, 340], [320, 360], [320, 380], [390, 450]];
const LETTERS = { "normal letters": {}, "a true double": { double: true }, "text-only zoom 200%": { zoom: true } };

describe("human help is on the screen, and nothing sits where Send was", { skip: !(chromium && existsSync(chromePath)) }, () => {
  let host, browser, context, page, errors, sent;
  before(async () => {
    host = await startMindpalServer(fileURLToPath(new URL("../..", import.meta.url)));
    browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  });
  after(async () => { await context?.close(); await browser?.close(); await host?.close(); });
  afterEach(() => assert.deepEqual(errors, []));

  async function open({ width, height, double = false, zoom = false, live = false, route = "Companion", phone = true, ready = `${PAGES[route].typing}:visible` }) {
    await context?.close();
    context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: "block" });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    [errors, sent] = [[], []];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(([on, base]) => {
      // The made-up server answers inside the browser, so the page counts as online even where the machine's own network is off.
      Object.defineProperty(Navigator.prototype, "onLine", { get: () => true });
      try {
        localStorage.setItem("mindpal.ageGateAdult.v1", "1");
        if (on) localStorage.setItem("mindpal.companion.base", base);
      } catch { /* private mode */ }
    }, [live, LIVE]);
    await page.route(/api\/companion\//, async (request) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (request.request().method() === "OPTIONS") return request.fulfill({ status: 204, headers });
      if (/status/.test(request.request().url())) return live ? request.fulfill({ headers, json: { available: true, model: "example-model" } }) : request.abort();
      sent.push(request.request().postDataJSON());
      return request.abort();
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
    await page.evaluate((to) => { location.hash = to; }, route);
    await page.locator(ready).waitFor({ state: "visible" });
    await page.waitForTimeout(400);
    // Every press is written down, and a call never leaves the page.
    await page.evaluate(() => {
      window.pressed = [];
      document.addEventListener("click", (event) => {
        const target = event.target.closest("a,button");
        if (target) window.pressed.push(target.getAttribute("href") || target.textContent.trim());
        if (target?.getAttribute("href")?.startsWith("tel:")) event.preventDefault();
      }, true);
    });
    if (double) await page.evaluate(doubleLetters);
    if (zoom) {
      const size = () => typing(route).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      const before = await size();
      await page.addStyleTag({ content: "*{-webkit-text-size-adjust:200%!important;text-size-adjust:200%!important}" });
      assert.equal(await size(), before * 2, "Chrome's text size really is twice");
    }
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
  const typing = (route) => page.locator(`${PAGES[route].typing}:visible`);
  const send = (route) => page.locator(`${PAGES[route].send}:visible`).last();
  const help = () => page.locator(".mp-reflect-crisis:visible");
  /** Where a thing is on the person's screen, which is not the whole page when the page has grown wider than the phone. */
  const onScreen = (locator) => locator.evaluate((el) => { const r = el.getBoundingClientRect(), v = visualViewport; return { x: r.left - v.offsetLeft, y: r.top - v.offsetTop, width: r.width, height: r.height }; });
  /** Puts Send so that its middle is this far down the screen; if a bar covers it there, the nearest place where it can be pressed. */
  async function sendAt(route, part) {
    const pressable = await send(route).evaluate((el, at) => {
      const v = visualViewport, want = v.height * at;
      el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      for (let step = 0; step < v.height; step += 4) for (const side of [step, -step]) {
        let r = el.getBoundingClientRect();
        window.scrollBy({ top: r.top - v.offsetTop + r.height / 2 - want - side, behavior: "instant" });
        r = el.getBoundingClientRect();
        if (Math.abs(r.top - v.offsetTop + r.height / 2 - want - side) < 2 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("button") === el) return true;
      }
      return false;
    }, part);
    assert.equal(pressable, true, "Send can be pressed");
    await page.waitForTimeout(60);
    return onScreen(send(route));
  }
  const spots = (r) => [[0.5, 0.5], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [r.x + 1 + (r.width - 2) * x, r.y + 1 + (r.height - 2) * y]);
  /** What the person can see and press, corner to corner. */
  const seen = () => help().evaluate((box) => {
    const v = visualViewport;
    const at = (el) => {
      const r = el.getBoundingClientRect();
      const inside = r.left >= v.offsetLeft - 1 && r.top >= v.offsetTop - 1 && r.right <= v.offsetLeft + v.width + 1 && r.bottom <= v.offsetTop + v.height + 1;
      const clear = [[0.5, 0.5], [0.04, 0.1], [0.96, 0.1], [0.04, 0.9], [0.96, 0.9]].every(([x, y]) => { const hit = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); return hit && (hit === el || el.contains(hit)); });
      return inside && clear ? "seen" : `not seen: ${Math.round(r.top - v.offsetTop)} to ${Math.round(r.bottom - v.offsetTop)} of ${Math.round(v.height)}`;
    };
    return Object.fromEntries([box.querySelector("strong"), ...box.querySelectorAll("a,button")].map((el) => [el.textContent, at(el)]));
  });
  /** Max 1804: the whole of 000, then the heading, are always seen. Only with large letters on a screen no more than 320 one way and 340 the other may the last two need a small scroll. */
  const short = (got, mode, width, height) => Object.entries(got).filter(([words, one]) => {
    if (one === "seen") return false;
    const last = words === CRISIS_COPY.lifelineLabel || words === "Help me now", [, top, bottom, tall] = /(-?\d+) to (-?\d+) of (\d+)/.exec(one).map(Number);
    return !(last && (mode.double || mode.zoom) && Math.min(width, height) <= 320 && Math.max(width, height) <= 340 && top > 0 && bottom - tall <= 60);
  }).length > 0;
  const ALL = { [CRISIS_COPY.title]: "seen", [CRISIS_COPY.emergencyLabel]: "seen", [CRISIS_COPY.lifelineLabel]: "seen", "Help me now": "seen" };
  const helpUnder = (points) => page.evaluate((list) => list.map(([x, y]) => document.elementFromPoint(x + visualViewport.offsetLeft, y + visualViewport.offsetTop)?.closest("a,button")?.textContent ?? null).filter(Boolean), points);

  for (const [route, live] of [["Companion", false], ["Companion", true], ["Reflect", false]]) for (const [way, screens] of Object.entries(SCREENS)) for (const [letters, mode] of Object.entries(LETTERS)) {
    it(`${route}${live ? ", live chat on" : ""}, ${way}, ${letters}: all on the screen in order, nothing where Send was, nothing sent, the words kept`, async () => {
      const wrong = [];
      for (const [width, height] of screens) for (const part of [0.25, 0.5, 0.8]) {
        const where = `${width}x${height}, Send at ${part}`;
        await open({ width, height, ...mode, live, route });
        if (live) await page.locator(".mp-companion-page").getByText(/Live chat is on \(example-model\)/).first().waitFor({ state: "visible" });
        await typing(route).fill(WORRYING);
        const was = await sendAt(route, part), middle = spots(was)[0];
        await page.touchscreen.tap(...middle);
        await help().waitFor({ state: "visible" });
        const note = (what, got, want) => { try { assert.deepEqual(got, want); } catch { wrong.push(`${where}: ${what} ${JSON.stringify(got)}`); } };
        note("under Send straight away", await helpUnder(spots(was)), []);
        await page.touchscreen.tap(...middle);
        await page.waitForTimeout(350);
        note("seen", await seen(), ALL);
        note("order", await help().locator("a,button").allInnerTexts(), [CRISIS_COPY.emergencyLabel, CRISIS_COPY.lifelineLabel, "Help me now"]);
        if (way !== "upright") note("side by side", await help().locator("a,button").evaluateAll((all) => { const r = all.map((el) => el.getBoundingClientRect()); return r.every((one) => Math.abs(one.top - r[0].top) < 2) && r[0].right <= r[1].left && r[1].right <= r[2].left; }), true);
        note("under Send", await helpUnder(spots(was)), []);
        for (const spot of spots(was)) await page.touchscreen.tap(...spot);
        note("pressed", (await page.evaluate(() => window.pressed)).slice(1), []);
        note("sent", sent, []);
        note("page", await page.evaluate(() => location.hash), `#${route}`);
        note("words", route === "Companion" ? await typing(route).inputValue() : await page.locator(".mp-reflect-msg-user:visible").last().locator("p").last().innerText(), WORRYING);
        if (mode.double) note("letters not exactly twice", await page.evaluate(() => [...window.sizes].filter(([el, size]) => el.isConnected && Math.abs(parseFloat(getComputedStyle(el).fontSize) - size * 2) > 0.05).length), 0);
      }
      assert.deepEqual(wrong, []);
    });
  }

  it("the words are the same, and what they mean comes after the buttons", async () => {
    for (const route of ["Companion", "Reflect"]) {
      await open({ width: 390, height: 740, route });
      await typing(route).fill(WORRYING);
      await send(route).tap();
      assert.equal(await help().innerText().then((text) => text.replace(/\s+/g, " ").trim()), `${CRISIS_COPY.title} ${CRISIS_COPY.emergencyLabel} ${CRISIS_COPY.lifelineLabel} Help me now ${CRISIS_COPY.body}`);
      assert.equal(await help().getAttribute("role"), "alert");
    }
  });

  it("with a keyboard, a second Enter presses nothing, and Tab goes to 000, Lifeline, then Help me now", async () => {
    for (const [route, key] of [["Companion", "Control+Enter"], ["Reflect", "Enter"]]) for (const phone of [true, false]) {
      await open({ width: phone ? 320 : 1280, height: phone ? 568 : 720, route, phone });
      await typing(route).fill(WORRYING);
      await typing(route).press(key);
      await help().waitFor({ state: "visible" });
      await page.keyboard.press(key);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(2000); // however long after, one Space straight after sending does not scroll the heading away
      await page.keyboard.press("Space");
      await page.waitForTimeout(500); // long enough for a page that scrolls to have moved
      assert.deepEqual(await page.evaluate(() => window.pressed), []);
      assert.deepEqual(await seen(), ALL, `${route} ${phone}`);
      const order = [];
      for (let i = 0; i < 3; i++) { await page.keyboard.press("Tab"); order.push(await page.evaluate(() => document.activeElement.textContent)); }
      assert.deepEqual(order, [CRISIS_COPY.emergencyLabel, CRISIS_COPY.lifelineLabel, "Help me now"]);
      assert.deepEqual(sent, []);
    }
  });

  it("the rest of the page is still there: scroll on, and the bars and the way out come back", async () => {
    for (const route of ["Companion", "Reflect"]) {
      await open({ width: 320, height: 568, double: true, route });
      await typing(route).fill(WORRYING);
      await send(route).evaluate((el) => el.click());
      await help().waitFor({ state: "visible" });
      const out = route === "Companion" ? page.locator(".mp-companion-page").getByRole("button", { name: "A small exercise", exact: true }) : page.locator(".mp-reflect-chat:visible").getByRole("button", { name: /Clear reflection/ });
      await out.evaluate((el) => el.click());
      await help().waitFor({ state: "detached" });
      assert.equal(await typing(route).isEditable(), true);
    }
  });

  it("a saved win, its photo and the typed words are still there after human help shows and the page is loaded again", async () => {
    const inStore = () => page.evaluate(async () => {
      const db = await new Promise((ok, no) => { const ask = indexedDB.open("mindpal-daily-win-photos-v1"); ask.onsuccess = () => ok(ask.result); ask.onerror = () => no(ask.error); });
      const all = await new Promise((ok) => { const ask = db.transaction("wins").objectStore("wins").getAll(); ask.onsuccess = () => ok(ask.result); });
      db.close();
      return Promise.all(all.map(async (win) => [win.text, win.photo?.size, [...new Uint8Array(await crypto.subtle.digest("SHA-256", await win.photo.arrayBuffer()))].join()]));
    });
    for (const route of ["Companion", "Reflect"]) {
      await open({ width: 320, height: 568, route: "Today", ready: '[data-w="save"]' });
      const picture = await page.evaluate(() => { const canvas = Object.assign(document.createElement("canvas"), { width: 60, height: 60 }); const pen = canvas.getContext("2d"); pen.fillStyle = "red"; pen.fillRect(0, 0, 60, 60); return canvas.toDataURL("image/png").split(",")[1]; });
      await page.locator('[data-w="gallery"]').setInputFiles({ name: "red.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") });
      await page.locator('[data-w="preview"]').waitFor({ state: "visible" });
      await page.locator('[data-w="words"]').fill("A made-up win");
      await page.locator('[data-w="save"]').click();
      await page.waitForFunction(() => /^Saved\./.test(document.querySelector('[data-w="saved"]').textContent));
      const before = await inStore();
      assert.equal(before.length, 1);
      assert.equal(before[0][0], "A made-up win");
      assert.ok(before[0][1] > 0);
      await page.evaluate((to) => { location.hash = to; }, route);
      await typing(route).fill(WORRYING);
      await send(route).tap();
      await help().waitFor({ state: "visible" });
      const words = () => (route === "Companion" ? typing(route).inputValue() : page.locator(".mp-reflect-msg-user:visible").last().locator("p").last().innerText());
      assert.equal(await words(), WORRYING);
      assert.deepEqual(await inStore(), before);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForTimeout(500);
      assert.deepEqual(await inStore(), before);
      assert.deepEqual(sent, []);
    }
  });

  for (const [letters, mode] of Object.entries(LETTERS)) it(`tiny screens, all three pages, ${letters}: 000 and the heading are seen, and a press where Send was hits nothing`, async () => {
    const wrong = [];
    for (const route of Object.keys(PAGES)) for (const [width, height] of TINY) for (const part of [0.3, 0.5, 0.7]) {
      const where = `${route} ${width}x${height}, Send at ${part}`;
      await open({ width, height, ...mode, route });
      await typing(route).fill(WORRYING);
      const was = await sendAt(route, part);
      await page.touchscreen.tap(...spots(was)[0]);
      await help().waitFor({ state: "visible" });
      // This way of doubling reaches a new box one frame after it is shown. Real large letters, and the text-only zoom here, are there from the start.
      if (mode.double) await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
      const hit = await helpUnder(spots(was));
      for (const spot of spots(was)) await page.touchscreen.tap(...spot);
      await page.waitForTimeout(300);
      for (const spot of spots(was)) await page.touchscreen.tap(...spot);
      const pressed = (await page.evaluate(() => window.pressed)).slice(1), got = await seen();
      if (hit.length || pressed.length || sent.length) wrong.push(`${where}: pressed ${JSON.stringify([...hit, ...pressed])} sent ${sent.length}`);
      if (short(got, mode, width, height)) wrong.push(`${where}: ${JSON.stringify(got)}`);
    }
    assert.deepEqual(wrong, []);
  });

  for (const [letters, mode] of Object.entries(LETTERS)) it(`sent with the keyboard, all three pages, ${letters}: the page does not slide away from the box`, async () => {
    const wrong = [];
    for (const [route, key] of [["Companion", "Control+Enter"], ["Reflect", "Enter"], ["Body, food and wellbeing", "Enter"]]) for (const [width, height] of [...Object.values(SCREENS).flat(), ...TINY]) for (const part of [0.3, 0.6]) {
      await open({ width, height, ...mode, route });
      await typing(route).fill(WORRYING);
      await typing(route).evaluate((el, at) => { const r = el.getBoundingClientRect(), v = visualViewport; window.scrollBy({ top: r.top - v.offsetTop + r.height / 2 - v.height * at, behavior: "instant" }); }, part);
      await page.keyboard.press(key);
      await help().waitFor({ state: "visible" });
      await page.waitForTimeout(150);
      await page.keyboard.press(key);
      await page.waitForTimeout(350);
      const got = await seen(), pressed = await page.evaluate(() => window.pressed);
      if (short(got, mode, width, height)) wrong.push(`${route} ${width}x${height} at ${part}: ${JSON.stringify(got)}`);
      if (pressed.length || sent.length) wrong.push(`${route} ${width}x${height} at ${part}: pressed ${JSON.stringify(pressed)} sent ${sent.length}`);
    }
    assert.deepEqual(wrong, []);
  });

  for (const [letters, mode] of Object.entries(LETTERS)) it(`a stopped chat opened again, ${letters}: 000 is seen after going away and back, after loading again, and a double tap on the way in presses nothing`, async () => {
    const wrong = [];
    const enlarge = async () => {
      if (mode.double) await page.evaluate(doubleLetters);
      if (mode.zoom) await page.addStyleTag({ content: "*{-webkit-text-size-adjust:200%!important;text-size-adjust:200%!important}" });
    };
    for (const route of ["Reflect", "Body, food and wellbeing"]) for (const [width, height] of [...Object.values(SCREENS).flat(), [320, 300], [320, 340], [390, 450]]) {
      const check = async (how) => {
        await help().waitFor({ state: "visible" });
        await page.waitForTimeout(500);
        const got = await seen();
        if (short(got, mode, width, height)) wrong.push(`${route} ${width}x${height} ${how}: ${JSON.stringify(got)}`);
      };
      await open({ width, height, ...mode, route });
      await typing(route).fill(WORRYING);
      await typing(route).press("Enter");
      await help().waitFor({ state: "visible" });
      await page.mouse.wheel(0, 400); // the person reads on, then leaves
      await page.waitForTimeout(100);
      await page.evaluate(() => { location.hash = "Today"; });
      await help().waitFor({ state: "hidden" });
      await page.evaluate((to) => { location.hash = to; }, route);
      await check("away and back");
      await page.reload({ waitUntil: "domcontentloaded" });
      await help().waitFor({ state: "visible" });
      await enlarge();
      await check("loaded again");
      // Loaded again on Today, then opened with a double tap on a made-up way in, in the middle of the screen.
      await page.evaluate(() => { location.hash = "Today"; });
      await help().waitFor({ state: "hidden" });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForTimeout(500);
      await enlarge();
      await page.evaluate((to) => {
        window.pressed = [];
        document.addEventListener("click", (event) => {
          const target = event.target.closest("a,button");
          if (target) window.pressed.push(target.getAttribute("href") || target.textContent.trim());
          if (target?.getAttribute("href")?.startsWith("tel:")) event.preventDefault();
        }, true);
        const way = Object.assign(document.createElement("div"), { id: "way-in" });
        way.style.cssText = `position:fixed;z-index:999;left:${visualViewport.offsetLeft}px;top:${visualViewport.offsetTop + visualViewport.height / 2 - 20}px;width:${visualViewport.width}px;height:40px;background:#fff`;
        way.addEventListener("click", () => { way.remove(); location.hash = to; });
        document.body.append(way);
      }, route);
      const middle = await page.evaluate(() => [visualViewport.width / 2, visualViewport.height / 2]);
      await page.touchscreen.tap(...middle);
      await help().waitFor({ state: "visible" });
      await page.touchscreen.tap(...middle);
      await page.waitForTimeout(200);
      await page.touchscreen.tap(...middle);
      const pressed = await page.evaluate(() => window.pressed);
      if (pressed.length) wrong.push(`${route} ${width}x${height} double tap on the way in: pressed ${JSON.stringify(pressed)}`);
      await check("opened from Today");
      if (sent.length) wrong.push(`${route} ${width}x${height}: sent ${sent.length}`);
    }
    assert.deepEqual(wrong, []);
  });

  for (const [letters, mode] of Object.entries(LETTERS)) it(`turning the phone and back, ${letters}: all of it stays on the screen, and a press where Send was hits nothing`, async () => {
    const wrong = [];
    for (const route of Object.keys(PAGES)) for (const [width, height] of [...Object.values(SCREENS).flat().filter(([w, h]) => w !== 390 || h !== 740).filter(([, h]) => h !== 693), [320, 300], [320, 340], [390, 450]]) {
      await open({ width, height, ...mode, route });
      await typing(route).fill(WORRYING);
      const was = await sendAt(route, 0.5), zoomed = await page.evaluate(() => visualViewport.scale);
      await page.touchscreen.tap(...spots(was)[0]);
      await help().waitFor({ state: "visible" });
      for (const [w, h] of [[height, width], [width, height]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(400);
        const now = await page.evaluate(() => ({ scale: visualViewport.scale, width: visualViewport.width, height: visualViewport.height }));
        // The same places on the glass: turning can change the page's zoom, and a place past the edge of the glass cannot be pressed.
        const got = await seen(), under = spots(was).map((spot) => spot.map((at) => (at * zoomed) / now.scale)).filter(([x, y]) => x < now.width && y < now.height);
        if (h === height && under.length !== 9) wrong.push(`${route} ${width}x${height}: turned back, only ${under.length} of 9 places are on the glass`);
        if (short(got, mode, width, height)) wrong.push(`${route} ${width}x${height} turned to ${w}x${h}: ${JSON.stringify(got)}`);
        const hit = await helpUnder(under);
        for (const spot of under) await page.touchscreen.tap(...spot);
        const pressed = (await page.evaluate(() => window.pressed.splice(1)));
        if (hit.length || pressed.length) wrong.push(`${route} ${width}x${height} turned to ${w}x${h}: pressed ${JSON.stringify([...hit, ...pressed])}`);
        if (pressed.length) break;
      }
    }
    assert.deepEqual(wrong, []);
  });
});
