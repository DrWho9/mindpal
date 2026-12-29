import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { HASH_ROUTES } from "../../src/qa/page-inventory.js";
import { startMindpalServer } from "../../scripts/smoke-server.mjs";

/**
 * Today with the new look, beside Today as it is. The look is OFF in the app, so this turns it on in a
 * throwaway copy, builds that copy and throws it away. Made-up person and wins only. Nothing goes out.
 * Run: node --test tests/today-look/look.test.mjs
 */
const root = fileURLToPath(new URL("../..", import.meta.url));
const chromePath = process.env.MINDPAL_CHROME || "/usr/local/bin/google-chrome";
const STEPS = ["settle", "verse", "reading", "win"];
const GROWTH = "mindpal.individualGrowth.v1";
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  chromium = null;
}

describe("the new look of Today on a phone", { skip: !(chromium && existsSync(chromePath)) }, () => {
  let copy, on, off, browser, flat, context, page, errors, outside, person;

  before(async () => {
    copy = mkdtempSync(join(tmpdir(), "mindpal-today-look-"));
    cpSync(root, copy, { recursive: true, filter: (from) => ![".git", "node_modules"].includes(basename(from)) });
    symlinkSync(join(root, "node_modules"), join(copy, "node_modules"));
    const file = join(copy, "src/today-look/switch.js");
    const text = readFileSync(file, "utf8");
    assert.ok(text.includes("TODAY_LOOK_ON = false"), "the switch must be off in the app itself");
    writeFileSync(file, text.replace("TODAY_LOOK_ON = false", "TODAY_LOOK_ON = true"));
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    execFileSync("node", ["scripts/build.mjs"], { cwd: copy, stdio: "ignore", env });
    on = await startMindpalServer(copy);
    off = await startMindpalServer(root);
    const args = ["--no-sandbox", "--disable-dev-shm-usage"];
    browser = await chromium.launch({ executablePath: chromePath, headless: true, args: [...args, "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    flat = await chromium.launch({ executablePath: chromePath, headless: true, args: [...args, "--disable-gpu", "--disable-3d-apis"] });
    const met = {};
    for (const host of [on, off]) met[host.origin] = await meet(host);
    person = met;
  });
  after(async () => {
    await browser?.close();
    await flat?.close();
    await on?.close();
    await off?.close();
    if (copy) rmSync(copy, { recursive: true, force: true });
  });
  afterEach(async () => {
    await context?.close();
    context = null;
    assert.deepEqual(errors, []);
    assert.deepEqual(outside, []);
  });

  async function start({ host = on, width = 390, height = 844, at = "2026-12-29T09:00:00+11:00", app = browser, growth, letters = 1, route = "Today", ...more } = {}) {
    await context?.close();
    context = await app.newContext({ viewport: { width, height }, timezoneId: "Australia/Sydney", locale: "en-AU", serviceWorkers: "block", storageState: person?.[host.origin], ...more });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    errors = [];
    outside = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => (route.request().url().startsWith("http://127.0.0.1:") ? route.continue() : (outside.push(route.request().url()), route.abort())));
    await page.clock.install({ time: new Date(at) });
    await page.addInitScript(([key, steps]) => {
      localStorage.setItem("mindpal.ageGateAdult.v1", "1");
      if (steps && !sessionStorage.getItem("set")) localStorage.setItem(key, JSON.stringify({ version: 1, date: "2026-12-29", ...steps }));
      sessionStorage.setItem("set", "1");
    }, [GROWTH, growth && Object.fromEntries(growth.map((mark, i) => [STEPS[i], mark]))]);
    await page.goto(`${host.origin}#${encodeURIComponent(route)}`);
    if (letters !== 1) await page.addStyleTag({ content: `html{font-size:${letters * 100}%!important}` });
  }
  async function today(options) {
    await start(options);
    await page.locator(".mp-today-hub .today-greeting").waitFor();
    await page.clock.runFor(2500);
  }
  async function meet(host) {
    await start({ host });
    await page.locator("#mp-signin-name").fill("QA");
    await page.locator("#mp-signin-user").fill("qa1");
    await page.locator("#mp-signin-pass").fill("smoke-test-1");
    for (const name of ["Create local profile", "No religion / prefer secular", "Continue with a secular space", "40–49", "Man", "Continue"]) {
      await page.getByRole("button", { name, exact: name.length < 9 }).click();
    }
    await page.locator(".today-greeting").waitFor();
    return context.storageState();
  }
  const main = () => page.locator(".mp29-main");
  const kept = () => page.evaluate(async () => {
    const all = Object.fromEntries(Object.entries(localStorage).sort());
    const open = (await indexedDB.databases()).map((db) => db.name).sort();
    const wins = await new Promise((resolve) => {
      const ask = indexedDB.open("mindpal-daily-win-photos-v1");
      ask.onerror = () => resolve(null);
      ask.onsuccess = () => {
        const db = ask.result;
        Promise.all([...db.objectStoreNames].map((name) => new Promise((done) => {
          const read = db.transaction(name).objectStore(name).getAll();
          read.onsuccess = () => done(read.result.map((win) => JSON.stringify(win, (k, v) => (v instanceof Blob ? v.size : v))));
        }))).then((stores) => resolve(stores.flat()));
      };
    });
    return { all, open, wins };
  });
  /** Everything a person can press or type in on Today, in order, by name. */
  const controls = () => page.evaluate(() => [...document.querySelectorAll(".mp-today-hub :is(button,a,input,textarea,select,summary,video)")]
    .map((el) => `${el.tagName} ${el.type ?? ""} ${el.getAttribute("aria-label") ?? el.textContent.trim()} ${el.disabled ? "off" : ""}`));
  const words = () => page.evaluate(() => {
    const walk = document.createTreeWalker(document.querySelector(".mp-today-hub"), NodeFilter.SHOW_TEXT);
    const all = [];
    while (walk.nextNode()) if (!walk.currentNode.parentElement.closest(".mp29-line,.mp29-act")) all.push(walk.currentNode.textContent);
    return all.join("").replace(/\s+/g, " ").trim();
  });

  it("keeps every control and every word, in the same order, whatever is open", async () => {
    for (const growth of [[], ["done"], ["done", "skipped"], ["done", "done", "done"], ["done", "done", "done", "done"]]) {
      const seen = {};
      for (const host of [off, on]) {
        await today({ host, growth });
        await page.getByRole("button", { name: "See the three steps" }).click();
        await page.getByRole("button", { name: "Sleep", exact: true }).click();
        seen[host.origin] = { controls: await controls(), words: await words() };
      }
      const now = seen[on.origin].controls;
      if (growth.length < 4) assert.match(now.shift(), /Start my morning|Next: /);
      assert.deepEqual(now, seen[off.origin].controls);
      assert.equal(seen[on.origin].words, seen[off.origin].words);
      assert.ok(now.length > 30);
    }
  });

  it("opens each next step through the list that was there, and the sun follows", async () => {
    await today({ growth: [] });
    let before = 0;
    for (const [i, [label, step]] of [["Start my morning", "Step 1"], ["Next: the verse", "Step 2"], ["Next: a short read", "Step 3"], ["Next: one win", "Step 4"]].entries()) {
      assert.equal(await main().innerText(), label);
      await main().click();
      await page.clock.runFor(800);
      const focused = page.locator(".mp-step-main:focus");
      assert.match(await focused.innerText(), new RegExp(step));
      assert.equal(await focused.getAttribute("aria-expanded"), "true");
      await page.waitForFunction(() => {
        const box = document.activeElement.getBoundingClientRect();
        return box.top >= 64 && box.bottom < innerHeight - 61;
      });
      await page.locator(".mp-individual-growth .is-current").getByRole("button", { name: "I’m done" }).click();
      // The sun waits while nobody can see it, and rises when the person comes back up.
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(250);
      await page.clock.runFor(2500);
      const line = await page.locator(".mp29-line").innerText();
      assert.equal((line.match(/, done/g) ?? []).length, i + 1);
      const up = await page.evaluate(() => -parseFloat(document.querySelector(".mp29-sky").style.backgroundImage.match(/circle at [\d.]+px (-?[\d.]+)px/)[1]) + parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--mp29-hz")));
      assert.ok(up > before, "the sun must be higher after every step");
      before = up;
    }
    assert.equal(await main().count(), 0);
    assert.equal(await page.locator(".mp29-act").innerText(), "Your morning is done");
  });

  it("a quick second tap on the main button presses nothing else, and Need support? is never held up", async () => {
    for (const [width, height, done] of [[390, 844, 1], [390, 844, 3], [320, 568, 0], [844, 390, 2]]) for (const gap of [100, 200, 300, 450, 600]) {
      await today({ width, height, growth: Array(done).fill("done"), hasTouch: true, isMobile: true });
      await page.clock.resume();
      await main().scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        window.pressed29 = [];
        document.addEventListener("click", (event) => {
          const on = event.target.closest("button,a,label,summary,input,textarea");
          if (on && !on.matches(".mp29-main")) window.pressed29.push(on.textContent || on.tagName);
        });
      });
      const box = await main().boundingBox();
      const [x, y] = [box.x + box.width / 2, Math.min(Math.max(box.y + box.height / 2, 70), height - 66)];
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(gap);
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(150);
      assert.deepEqual(await page.evaluate(() => window.pressed29), [], `${width}x${height} step ${done} after ${gap}`);
      assert.notEqual(await page.evaluate(() => document.activeElement.tagName), "TEXTAREA");
    }
    await today({ growth: [], hasTouch: true, isMobile: true });
    await page.clock.resume();
    await main().tap();
    await page.locator(".topbar").getByRole("button", { name: /Need support/ }).tap();
    await page.waitForFunction(() => location.hash.includes("support"));
    // And once the moment is over, everything can be pressed again.
    await today({ growth: [], hasTouch: true, isMobile: true });
    await page.clock.resume();
    await main().tap();
    await page.waitForTimeout(1000);
    await page.getByRole("button", { name: "I’m done" }).first().tap();
    await page.locator(".mp29-main", { hasText: "Next: the verse" }).waitFor({ state: "attached" });
  });

  it("turns the words and the sky together on the way to full daylight, and back when the last step is undone", async () => {
    // Tall enough to see the sky and the last step at once.
    await today({ growth: ["done", "done", "done"], height: 5200 });
    const now = () => page.evaluate(() => {
      const part = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      const level = (text) => text.match(/\d+/g).slice(0, 3).reduce((sum, v, i) => sum + part(+v) * [0.2126, 0.7152, 0.0722][i], 0);
      const picture = document.querySelector(".mp29-sky").style.backgroundImage;
      const top = level(picture.slice(picture.lastIndexOf("linear-gradient(")).match(/rgb\([^)]*\)/)[0]);
      const words = level(getComputedStyle(document.querySelector(".mp29-hero h1")).color);
      return { ratio: (Math.max(top, words) + 0.05) / (Math.min(top, words) + 0.05), dark: words < 0.2 };
    });
    for (const [name, dark] of [["I’m done", true], ["Undo win", false]]) {
      const seen = [await now()];
      await page.locator(".mp-growth-win").getByRole("button", { name }).last().click();
      for (let i = 0; i < 40; i += 1) {
        await page.clock.runFor(50);
        seen.push(await now());
      }
      assert.ok(seen.every((one) => one.ratio >= 4.5), `under 4.5 on the way: ${Math.min(...seen.map((one) => one.ratio))}`);
      assert.equal(seen[0].dark, !dark);
      assert.equal(seen.at(-1).dark, dark);
      assert.equal(seen.filter((one, i) => i && one.dark !== seen[i - 1].dark).length, 1, "the words change once");
    }
  });

  it("says a skipped step was skipped, and the sun does not stop there", async () => {
    await today({ growth: ["done", "skipped"] });
    assert.match(await page.locator(".mp29-line li").nth(1).innerText(), /^Verse\s+skipped$/);
    assert.equal(await page.locator(".mp29-line li.has-sun").innerText(), "Breathe\n, done");
    assert.equal(await page.locator(".mp29-line li").nth(1).locator("svg").count(), 0);
  });

  it("writes nothing by itself, and keeps wins, half-written words and steps, off, on and off again", async () => {
    for (const host of [on]) {
      await today({ host, growth: ["done", "done"] });
      await page.locator(".mp-win-of-day textarea").fill("A made-up win");
      await page.locator(".mp-wotd-save").click();
      await page.getByText("A made-up win").first().waitFor({ state: "attached" }).catch(() => {});
      await page.locator(".mp-win-of-day textarea").fill("Half a made-up");
      await page.clock.runFor(1500);
      const first = await kept();
      assert.match(JSON.stringify(first), /A made-up win/);
      assert.match(JSON.stringify(first), /Half a made-up/);
      const swap = async (origin) => {
        await page.unroute("**/*");
        await page.route("**/*", async (route) => {
          const url = route.request().url();
          if (!url.startsWith(on.origin)) return route.abort();
          return route.fulfill({ response: await route.fetch({ url: url.replace(on.origin, origin) }) });
        });
        await page.reload();
        await page.locator(".today-greeting").waitFor();
        await page.clock.runFor(2500);
        assert.equal(await page.locator(".mp29-hero").count(), origin === on.origin ? 1 : 0);
        assert.deepEqual(await kept(), first);
        assert.equal(await page.locator(".mp-win-of-day textarea").inputValue(), "Half a made-up");
      };
      await swap(off.origin);
      await swap(on.origin);
      await swap(off.origin);
    }
  });

  it("leaves Need support? as it was: same words, size, place and colours, on top, and it opens the same page", async () => {
    for (const [width, height, letters] of [[280, 667, 1], [320, 568, 2], [390, 844, 1], [844, 390, 1], [1280, 800, 1], [1280, 800, 2]]) {
      const seen = {};
      for (const host of [off, on]) {
        await today({ host, width, height, letters, growth: ["done"] });
        const help = page.locator(".topbar").getByRole("button", { name: /Need support/ });
        seen[host.origin] = { look: await help.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const css = getComputedStyle(el);
          const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return [el.innerText, ...["x", "y", "width", "height"].map((k) => Math.round(box[k] * 10)), css.color, css.fontSize, css.zIndex, el.contains(top)];
        }), picture: (await help.screenshot({ animations: "disabled" })).toString("base64") };
        await page.evaluate(() => scrollTo(0, 900));
        await page.clock.runFor(200);
        await help.click();
        await page.waitForFunction(() => location.hash.includes("support"));
        assert.equal(await page.evaluate(() => document.documentElement.className.includes("mp-look-29")), false);
      }
      assert.deepEqual(seen[on.origin].look, seen[off.origin].look);
      assert.equal(seen[on.origin].look.at(-1), true);
      if (width >= 700) assert.equal(seen[on.origin].picture, seen[off.origin].picture, `Need support? looks different at ${width}`);
    }
  });

  it("changes no other page: the same picture when it is opened, the same styles and places after Today", async () => {
    const routes = HASH_ROUTES.filter((item) => !item.adultHidden && item.route !== "Today").map((item) => item.route);
    assert.ok(routes.length > 10);
    const to = async (route) => {
      await page.evaluate((next) => { location.hash = encodeURIComponent(next); }, route);
      await page.locator(".mp-today-hub").waitFor({ state: "detached" });
      await page.clock.runFor(1200);
      await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
    };
    /** A page can still be settling. It counts once two in a row are the same. */
    const settled = async (look) => {
      let last = null;
      for (let i = 0; i < 12; i += 1) {
        const now = await look();
        if (now === last) return now;
        last = now;
        await page.clock.runFor(400);
        await page.waitForTimeout(150);
      }
      return last;
    };
    for (const route of routes) {
      const seen = [];
      for (const host of [off, on]) {
        // Without movement, because some pages breathe and never stand quite still.
        await today({ host, reducedMotion: "reduce" });
        await to(route);
        const styles = await settled(() => page.evaluate(() => JSON.stringify([document.documentElement.className, document.documentElement.style.cssText, ...[document.documentElement, ...document.body.querySelectorAll("*")].map((el) => {
          const css = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          return [el.tagName, box.x, box.y, box.width, box.height, css.color, css.backgroundColor, css.backgroundImage, css.fontFamily, css.fontSize, css.fontWeight, css.lineHeight, css.padding, css.borderRadius, css.boxShadow, css.opacity, css.zIndex, css.position].join();
        })])));
        seen.push(styles);
      }
      assert.ok(seen[1] === seen[0], `${route} has other styles after Today`);
      // Some pages draw a rounded corner in two ways, look or no look, by chance. So each side may be opened
      // a few times, but one picture has to be exactly the same on both.
      const pictures = new Map([[off, new Set()], [on, new Set()]]);
      const same = () => [...pictures.get(on)].some((picture) => pictures.get(off).has(picture));
      for (let i = 0; i < 6 && !same(); i += 1) {
        for (const host of [off, on]) {
          await start({ host, route, reducedMotion: "reduce" });
          await page.locator("main").waitFor();
          await page.clock.runFor(1200);
          assert.equal(await page.locator(".mp-today-hub").count(), 0);
          pictures.get(host).add(await settled(async () => (await page.screenshot({ animations: "disabled", caret: "hide" })).toString("base64")));
        }
      }
      assert.ok(same(), `${route} looks different`);
    }
  });

  it("goes back to before dawn at midnight, brings the moon at six, and takes it away the next morning", async () => {
    await today({ growth: ["done", "done"], at: "2026-12-29T17:59:30+11:00" });
    assert.match(await page.locator(".mp29-hero h1").innerText(), /Good afternoon/);
    assert.equal(await main().count(), 1);
    await page.clock.runFor(32_000);
    await page.locator(".mp29-hero h1", { hasText: "Good evening" }).waitFor();
    assert.equal(await main().count(), 0);
    assert.equal(await page.locator(".mp29-line li").count(), 0);
    await page.clock.fastForward("05:59:50");
    await page.clock.runFor(15_000);
    await page.locator(".mp29-hero h1", { hasText: "Good morning" }).waitFor();
    assert.match(await page.locator(".mp-civil-date").innerText(), /30 December/);
    assert.equal(await main().innerText(), "Start my morning");
    assert.equal(await page.locator(".mp-individual-growth .mp-step-flag").count(), 0, "the list and the sun must agree");
  });

  it("is complete without WebGL, and when the phone takes the picture away", async () => {
    for (const app of [flat, browser]) {
      await today({ app, growth: ["done"] });
      const canvas = page.locator(".mp29-sky canvas");
      if (app === browser) {
        assert.equal(await canvas.evaluate((el) => el.hidden), false);
        await canvas.evaluate((el) => el.getContext("webgl").getExtension("WEBGL_lose_context").loseContext());
        await page.waitForFunction(() => document.querySelector(".mp29-sky canvas").hidden);
      }
      assert.equal(await canvas.evaluate((el) => el.hidden), true);
      assert.match(await page.locator(".mp29-sky").evaluate((el) => el.style.backgroundImage), /radial-gradient.+linear-gradient/);
      assert.equal(await main().innerText(), "Next: the verse");
    }
  });

  it("stands still when movement is turned off, and draws nothing when nobody can see it", async () => {
    const frames = () => page.evaluate(async () => {
      let count = 0;
      const proto = WebGLRenderingContext.prototype;
      const real = proto.drawArrays;
      proto.drawArrays = function draw(...rest) { count += 1; return real.apply(this, rest); };
      window.stop29 = () => { proto.drawArrays = real; return count; };
    });
    await today({ growth: ["done"], reducedMotion: "reduce" });
    await frames();
    await page.clock.runFor(1500);
    assert.equal(await page.evaluate(() => window.stop29()), 0);
    await today({ growth: ["done"] });
    await frames();
    await page.clock.runFor(1000);
    assert.ok(await page.evaluate(() => window.stop29()) > 3);
    await page.evaluate(() => scrollTo(0, 2500));
    await page.waitForTimeout(300);
    await page.clock.runFor(200);
    await frames();
    await page.clock.runFor(1000);
    assert.equal(await page.evaluate(() => window.stop29()), 0);
  });

  it("can be read on every sky, measured on the screen, and nothing is cut", async () => {
    const eye = await (await browser.newContext()).newPage();
    for (const app of [browser, flat]) for (const [width, height, letters] of [[320, 667, 1], [390, 844, 1], [390, 844, 2], [1280, 800, 1]]) for (const step of [0, 1, 2, 3, 4, "evening"]) {
      const colorScheme = step === 4 && width === 390 ? "dark" : "light";
      await today({ app, width, height, letters, colorScheme, growth: Array(step === "evening" ? 1 : step).fill("done"), at: step === "evening" ? "2026-12-29T20:00:00+11:00" : undefined });
      const boxes = await page.evaluate(() => [...document.querySelectorAll(".mp29-hero p,.mp29-hero h1,.mp29-line li>span,.mp29-act h2")].map((el) => {
        el.querySelector(".mp29-said")?.remove();
        const range = document.createRange();
        range.selectNodeContents(el);
        return [el.textContent, [...range.getClientRects()].map((r) => [r.x, r.y, r.width, r.height]), getComputedStyle(el).color.match(/\d+/g).map(Number)];
      }));
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains("mp29-daysky")), step === 4 && colorScheme === "light");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.addStyleTag({ content: ".mp29-hero *{color:transparent!important}.mp29-hero svg,.mp29-line li>i,.topbar,.bottom-tabs,.demo-banner,.sidebar{visibility:hidden!important}" });
      await page.clock.runFor(100);
      const picture = (await page.screenshot()).toString("base64");
      const low = await eye.evaluate(async ([data, all]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
        const pen = canvas.getContext("2d");
        pen.drawImage(image, 0, 0);
        const part = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
        const out = [];
        for (const [text, rects, [r, g, b]] of all) for (const [x, y, w, h] of rects) {
          if (w < 3 || h < 3 || y < 0 || y + h > image.height || x < 0) continue;
          const { data: dots } = pen.getImageData(x, y, w, h);
          const levels = [];
          for (let i = 0; i < dots.length; i += 4) levels.push(0.2126 * part(dots[i]) + 0.7152 * part(dots[i + 1]) + 0.0722 * part(dots[i + 2]));
          levels.sort((a, b) => a - b);
          const ink = 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
          // The hardest hundredth of the dots behind the words, on whichever side they are nearer to.
          const back = levels[Math.floor(levels.length * (ink > 0.5 ? 0.99 : 0.01))];
          const ratio = (Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05);
          if (ratio < 4.5) out.push(`${text} ${ratio.toFixed(2)}`);
        }
        return out;
      }, [picture, boxes]);
      assert.deepEqual(low, [], `${app === flat ? "plain" : "drawn"} ${width}x${height} letters x${letters} step ${step}`);
    }
    await eye.context().close();
  });
});
