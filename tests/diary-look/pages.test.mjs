import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { addDiaryLookStyles } from "../../src/diary-look/build-step.mjs";
import { bareStyles } from "../look-base.mjs";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const base = "https://example.test/mindpal/";
const root = new URL("../../", import.meta.url);
const FONTS = ["newsreader", "figtree"].map(name => base + "fonts/" + name + "-latin.woff2");
const chrome = process.env.MINDPAL_CHROME || undefined;
let browser, profile;

async function open(mode, route, width = 390, height = 844, colorScheme = "light") {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme,
    reducedMotion: "reduce", serviceWorkers: "block", timezoneId: "Australia/Sydney",
    locale: "en-AU", storageState: profile });
  const requests = [], errors = [];
  // All requests are fulfilled directly from the checkout. No server or network passthrough.
  await context.route("**/*", async (intercept) => {
    const req = intercept.request();
    const url = req.url();
    requests.push([req.method(), url]);
    if (!url.startsWith(base) || req.method() !== "GET" || req.postData()) {
      errors.push("Unexpected request: " + req.method() + " " + url);
      return intercept.abort();
    }
    const rel = new URL(url).pathname.slice("/mindpal/".length) || "index.html";
    if (rel === "api/companion/status") return intercept.fulfill({ status: 404, body: "not found" });
    const path = fileURLToPath(new URL(rel, root));
    if (rel.startsWith("assets/index-") && rel.endsWith(".css")) {
      const css = bareStyles(readFileSync(path, "utf8"));
      const body = mode === "base" ? css : mode === "on" ? addDiaryLookStyles(css, { on: true }) : addDiaryLookStyles(css, { on: false });
      return intercept.fulfill({ contentType: "text/css", body });
    }
    return intercept.fulfill({ path });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.setFixedTime(new Date("2026-12-29T09:00:00+11:00"));
  await page.addInitScript(() => localStorage.setItem("mindpal.ageGateAdult.v1", "1"));
  await page.goto(base + "#" + encodeURIComponent(route));
  return { page, requests, close: async () => { await context.close(); assert.deepEqual(errors, []); } };
}

before(async () => {
  browser = await chromium.launch({ executablePath: chrome, headless: true,
    args: ["--disable-background-networking", "--disable-dev-shm-usage", "--disable-3d-apis"] });
  const { page, close } = await open("base", "Today");
  await page.locator("#mp-signin-name").fill("Sample");
  await page.locator("#mp-signin-user").fill("diaryfixture");
  await page.locator("#mp-signin-pass").fill(randomUUID());
  for (const name of ["Create local profile", "No religion / prefer secular", "Continue with a secular space", "40–49", "Man", "Continue"]) {
    await page.getByRole("button", { name, exact: name.length < 9 }).click();
  }
  await page.locator(".today-greeting").waitFor();
  profile = await page.context().storageState({ indexedDB: true });
  await close();
});
after(async () => browser?.close());

const button = (parent, name) => parent.getByRole("button", { name, exact: true });
const support = page => page.locator(".topbar").getByRole("button", { name: /Need support/ });
async function snapshot(page, selector) {
  const root = page.locator(selector);
  await root.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const help = await support(page).evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return [el.innerText, x, y, width, height, style.fontSize, style.color,
      el.contains(document.elementFromPoint(x + width/2, y + height/2))];
  });
  assert.ok(help.at(-1), "support is on top");
  const content = await root.evaluate(el => [el.textContent,
    [...el.querySelectorAll("button,a,input,textarea,summary,select")].map(n =>
      [n.tagName, n.innerText, n.getAttribute("aria-label"), n.disabled, n.value, n.tabIndex])]);
  const image = createHash("sha256").update(await page.screenshot({ animations: "disabled", fullPage: selector === ".mp-lane-journal" })).digest("hex");
  return { help, content, image };
}

for (const route of ["My diary", "Today"]) {
  test(route + " — OFF matches original pixels, controls, storage and requests. ON keeps words, order and help", async () => {
    const runs = {};
    for (const mode of ["base", "off", "on"]) {
      const { page, requests, close } = await open(mode, route);
      const views = [];
      if (route === "My diary") {
        await page.locator("#diary-body").fill("Invented draft");
        views.push(await snapshot(page, ".mp-lane-journal"));
        await button(page, "Save note").click();
        await page.locator(".notes-list .note").waitFor();
        views.push(await snapshot(page, ".mp-lane-journal"));
      } else {
        await page.locator("#mp-win-winOfDay").fill("Invented win");
        await page.locator('[data-w="tonight"]').click();
        const sheet = page.locator("dialog.mp-look[open]");
        await sheet.getByText("No wins saved yet today. Small ones count.").waitFor();
        views.push(await snapshot(page, "dialog.mp-look[open]"));
        await button(sheet, "Other days").click();
        await sheet.locator(".mp-look-top [aria-current]").filter({ hasText: "Other days" }).waitFor();
        views.push(await snapshot(page, "dialog.mp-look[open]"));
      }
      const session = await page.evaluate(() => ({ ...sessionStorage }));
      const stores = await page.context().storageState({ indexedDB: true });
      runs[mode] = { views, session, stores, requests: [...requests].sort() };
      await support(page).click();
      await page.waitForFunction(() => location.hash.includes("support"));
      await close();
    }
    assert.deepEqual(runs.off, runs.base);
    const strip = run => run.views.map(({ help, content }) => ({ help, content }));
    assert.deepEqual(strip(runs.on), strip(runs.base));
    assert.deepEqual(runs.on.stores, runs.base.stores);
    assert.deepEqual(runs.on.session, runs.base.session);
    // With the look the diary shows our own two fonts, which Today already uses, so those two files and nothing else may be asked for as well.
    const others = run => run.requests.filter(([, url]) => !FONTS.includes(url));
    assert.deepEqual(others(runs.on), others(runs.base));
    for (const [i, view] of runs.on.views.entries()) assert.notEqual(view.image, runs.off.views[i].image);
  });
}

test("draft, saved note, saved win and its unfinished edit survive a style change", async () => {
  const { page, close } = await open("off", "My diary");
  const enable = async () => {
    const before = await page.context().storageState({ indexedDB: true });
    const style = await page.addStyleTag({ content: addDiaryLookStyles("", { on: true }) });
    assert.deepEqual(await page.context().storageState({ indexedDB: true }), before);
    return style;
  };
  const diary = page.locator("#diary-body");
  await button(page, "Save on this device").click();
  await page.getByText("Saved on this browser", { exact: true }).waitFor();
  await diary.fill("An invented walk");
  await button(page, "Save note").click();
  await page.locator(".notes-list .note").waitFor();
  await diary.fill("Invented second draft");
  const style = await enable();
  assert.equal(await diary.inputValue(), "Invented second draft");
  assert.equal(await page.locator(".note p").innerText(), "An invented walk");
  assert.equal(await diary.evaluate(el => getComputedStyle(el).fontFamily.includes("Newsreader")), true);
  await style.evaluate(el => { el.sheet.disabled = true; });
  assert.equal(await diary.inputValue(), "Invented second draft");
  await page.goto(base + "#Today");
  await page.locator("#mp-win-winOfDay").fill("Invented first win");
  await page.locator('[data-w="save"]').click();
  await page.locator('[data-w="saved"]').waitFor();
  await page.locator('[data-w="tonight"]').click();
  const sheet = page.locator("dialog.mp-look[open]");
  await button(sheet, "Change: Invented first win").click();
  const edit = sheet.locator("textarea");
  await edit.fill("Invented changed win");
  const winStyle = await enable();
  const save = button(sheet, "Save words");
  assert.deepEqual(await save.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.color, style.backgroundColor];
  }), ["rgb(59, 20, 9)", "rgb(255, 227, 210)"]);
  assert.equal(await edit.inputValue(), "Invented changed win");
  await button(sheet, "Close").click();
  await button(sheet, "Go on writing").click();
  await winStyle.evaluate(el => { el.sheet.disabled = true; });
  assert.equal(await edit.inputValue(), "Invented changed win");
  await close();
});

test("both themes, narrow, landscape, desktop and doubled letters fit the diary and both sheets", async () => {
  const { page, close } = await open("on", "My diary");
  const sizes = [[280, 667, 1], [320, 568, 2], [390, 844, 1], [844, 390, 1], [768, 1024, 1], [1280, 800, 1]];
  async function fits(selector) {
    const panel = page.locator(selector);
    await panel.waitFor();
    for (const [width, height, scale] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(n => document.documentElement.style.fontSize = n * 100 + "%", scale);
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        const overflow = await panel.evaluate(el => {
          const rect = el.getBoundingClientRect();
          const items = [el, ...el.querySelectorAll("button,textarea,input,h2,p,summary,.mp-look-page,.diary-editor,.storage-choice")];
          return items.filter(n => n.getClientRects().length && n.closest(".diary-chat") === null)
            .filter(n => n.getBoundingClientRect().right > Math.min(rect.right, innerWidth) + 1 ||
              n.getBoundingClientRect().left < Math.max(rect.left, 0) - 1 ||
              n.matches("button,p,h2,summary") && n.scrollWidth > n.clientWidth + 1)
            .map(n => [n.tagName, n.className]);
        });
        assert.deepEqual(overflow, [], selector + " " + width + " " + colorScheme + " " + JSON.stringify(overflow));
      }
    }
  }
  await page.locator("#mp-win-journal").fill("x".repeat(150));
  await button(page, "Save this win").click();
  await page.locator(".mp-wins-journal li").waitFor();
  await page.locator("#diary-body").fill("y".repeat(150));
  await button(page, "Save note").click();
  await page.locator(".notes-list .note").waitFor();
  await fits(".mp-lane-journal");
  await page.goto(base + "#Today");
  await page.locator('[data-w="tonight"]').click();
  await page.locator(".mp-look-text").waitFor();
  await fits("dialog.mp-look[open]");
  await button(page.locator(".mp-look-top"), "Other days").click();
  await page.getByText("Earlier days will be here from tomorrow.").waitFor();
  await fits("dialog.mp-look[open]");
  await close();
});

test("reading type, controls on a phone set to dark, Talk to diary and keyboard support", async t => {
  const { page, close } = await open("off", "My diary", 1280, 900, "dark");
  try {
    await page.locator("#mp-win-journal").fill("Invented win");
    await button(page, "Save this win").click();
    await page.locator(".mp-wins-journal li").waitFor();
    await page.locator("#diary-body").fill("Invented note");
    await button(page, "Save note").click();
    await page.locator(".notes-list .note").waitFor();

    const chat = page.locator(".mp-lane-journal > .diary-chat");
    await chat.waitFor();
    const chatStyles = () => chat.evaluate(el => [el, ...el.querySelectorAll("*")].map(n => {
      const s = getComputedStyle(n);
      return [s.font, s.color, s.backgroundColor, s.padding, s.border, s.display];
    }));
    const originalChat = await chatStyles();
    const focusSupport = async () => {
      await page.keyboard.press("Tab");
      await support(page).focus();
      return support(page).evaluate(el => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return [el.matches(":focus-visible"), s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0,
          r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
          el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)), s.outline];
      });
    };
    const originalFocus = await focusSupport();
    await page.addStyleTag({ content: addDiaryLookStyles("", { on: true }) });
    await page.evaluate(() => document.fonts.ready);
    await t.test("chat stays separate and support keeps visible focus", async () => {
      assert.deepEqual(await chatStyles(), originalChat);
      assert.deepEqual(originalFocus.slice(0, 4), [true, true, true, true]);
      assert.deepEqual(await focusSupport(), originalFocus);
    });
    await t.test("saved notes and wins share the large reading face", async () => {
      const reading = await page.locator(".note p, .mp-wins-journal .mp-wins-list li span").evaluateAll(nodes =>
        nodes.map(n => [getComputedStyle(n).fontFamily, parseFloat(getComputedStyle(n).fontSize)]));
      assert.equal(reading.length, 2);
      assert.deepEqual(reading[0], reading[1]);
      assert.match(reading[0][0], /MP Newsreader/);
      assert.ok(reading[0][1] >= 20);
    });
    await t.test("labels, summaries and small headings have weight 650", async () => {
      for (const selector of [".mp-wins-journal label", ".diary-editor label", ".diary-editor summary", ".diary-aside h4"]) {
        const weights = await page.locator(selector).evaluateAll(nodes => nodes.map(n => getComputedStyle(n).fontWeight));
        assert.ok(weights.length && weights.every(w => w === "650"), selector + " " + weights);
      }
    });
    await t.test("controls and placeholders pass 4.5 to 1 on every panel colour", async () => {
      const checked = await page.locator(".mp-lane-journal :is(.mp-wins-journal, .storage-choice, .diary-editor, .diary-aside, .note, .search) :is(button, input, textarea)").evaluateAll(nodes => {
        function luminance(rgb) {
          const [r, g, b] = rgb.match(/[\d.]+/g).map(Number).map(x => x / 255)
            .map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
          return .2126 * r + .7152 * g + .0722 * b;
        }
        const results = [];
        for (const n of nodes.filter(n => n.getClientRects().length && !n.disabled)) {
          const backgrounds = [];
          for (let p = n; p && !backgrounds.length; p = p.parentElement) {
            const s = getComputedStyle(p);
            if (s.backgroundImage !== "none") backgrounds.push(...s.backgroundImage.match(/rgb\([^)]+\)/g) || []);
            else if (s.backgroundColor.startsWith("rgb(")) backgrounds.push(s.backgroundColor);
          }
          for (const pseudo of n.placeholder ? [null, "::placeholder"] : [null]) {
            const s = getComputedStyle(n, pseudo);
            const fg = luminance(s.color);
            const ratios = backgrounds.map(bg => luminance(bg)).map(bg =>
              (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05));
            results.push([n.id || n.className || n.tagName, pseudo, s.opacity, s.color, Math.min(...ratios)]);
          }
        }
        return results;
      });
      assert.equal(checked.filter(([, pseudo]) => pseudo).length, 3);
      assert.ok(checked.some(([name]) => name === "text-button"));
      for (const row of checked) {
        const [, , opacity, color, ratio] = row;
        assert.ok(opacity === "1" && color.startsWith("rgb(") && Number.isFinite(ratio) && ratio >= 4.5, JSON.stringify(row));
      }
    });
  } finally { await close(); }
});
