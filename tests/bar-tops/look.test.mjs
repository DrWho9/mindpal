import { addBarTopStyles } from "../../src/bar-tops/build-step.mjs";
import { bareStyles } from "../look-base.mjs";
import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { accessSync, constants, existsSync, readFileSync, statSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const root = new URL("../../", import.meta.url);
const site = "https://example.test/mindpal/";
const path = name => fileURLToPath(new URL(name, root));
const { cssFile } = JSON.parse(readFileSync(path("scripts/.last-build.json"), "utf8"));
const css = bareStyles(readFileSync(path("assets/" + cssFile), "utf8"));
const extra = options => addBarTopStyles(css, options).slice(css.length);
let browser, page;
const outside = [], errors = [], requests = [];

before(async () => {
  const executablePath = process.env.MINDPAL_CHROME || chromium.executablePath();
  try {
    if (!statSync(executablePath).isFile()) throw new Error();
    accessSync(executablePath, constants.X_OK);
  } catch {
    throw new Error("Chromium unavailable. Set MINDPAL_CHROME to an existing executable.");
  }
  browser = await chromium.launch({
    executablePath,
    args: ["--disable-gpu", "--disable-background-networking"]
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, offline: true, serviceWorkers: "block", reducedMotion: "reduce"
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", error => errors.push(error.message));
  await context.route("**/*", route => {
    const address = route.request().url();
    requests.push(address);
    if (!address.startsWith(site)) {
      outside.push(address);
      return route.abort();
    }
    const file = path(new URL(address).pathname.slice("/mindpal/".length) || "index.html");
    if (file === path("assets/" + cssFile)) return route.fulfill({ contentType: "text/css", body: css });
    return file.startsWith(path(".")) && existsSync(file) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.addInitScript(() => localStorage.setItem("mindpal.ageGateAdult.v1", "1"));
  await page.goto(site + "#Today");
  // Generated for this isolated browser context only.
  const fixture = randomUUID().slice(0, 8);
  await page.locator("#mp-signin-name").fill(`QA ${fixture}`);
  await page.locator("#mp-signin-user").fill(`qa-${fixture}`);
  await page.locator("#mp-signin-pass").fill(randomUUID());
  for (const name of ["Create local profile", "No religion / prefer secular", "Continue with a secular space", "40–49", "Man", "Continue"]) {
    await page.getByRole("button", { name, exact: name.length < 9 }).click();
  }
  await page.locator(".today-greeting").waitFor();
});

after(async () => {
  await browser?.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
});

const state = () => page.evaluate(async () => ({
  local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie,
  databases: await indexedDB.databases(), caches: await caches.keys(),
  bar: document.querySelector(".bottom-tabs").outerHTML,
  style: getComputedStyle(document.querySelector(".bottom-tabs")).borderRadius
}));
const controls = () => page.evaluate(() => Array.from(
  document.querySelectorAll("button, a, input, select, textarea, [role=button]"),
  e => [e.tagName, e.getAttribute("aria-label"), e.textContent, e.disabled, e.tabIndex, e.getAttribute("href")]
));
const help = () => page.locator(".topbar").getByRole("button", { name: /Need support/ });
const geometry = el => {
  const r = el.getBoundingClientRect(), s = getComputedStyle(el);
  return [el.textContent, r.x, r.y, r.width, r.height, s.color, s.backgroundColor, s.fontFamily,
    el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))];
};
const open = async (route, selector) => {
  await page.goto(site + "#" + encodeURIComponent(route));
  await page.locator(selector).first().waitFor();
};
async function toggle(on) {
  await page.evaluate(text => {
    document.getElementById("p3-check")?.remove();
    if (!text) return;
    const style = document.createElement("style");
    style.id = "p3-check";
    style.textContent = text;
    document.head.append(style);
  }, extra({ on: on === true }));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

test("OFF shows nothing new, saves nothing and sends no requests", async () => {
  const original = await state(), count = requests.length;
  const picture = await page.screenshot();
  await toggle();
  assert.equal(extra({ on: false }), "");
  assert.deepEqual(await state(), original);
  assert.ok(picture.equals(await page.screenshot()));
  assert.deepEqual(requests.slice(count), []);
});

test("existing five tabs float, keep their order and activate the original routes", async () => {
  const original = await controls();
  const top = await help().evaluate(geometry);
  await toggle(true);
  assert.deepEqual(await controls(), original);
  assert.deepEqual(await help().evaluate(geometry), top);
  assert.equal(top.at(-1), true, "the support control must be reachable at its center");
  const tabs = page.locator(".bottom-tabs .bottom-tab");
  assert.equal(await tabs.count(), 5);
  const bar = await page.locator(".bottom-tabs").boundingBox();
  assert.ok(bar.x >= 10 && bar.y + bar.height <= 838, "bar must float above both edges");
  for (const [i, route] of ["Today", "Explore", "My diary", "Focus", "Companion"].entries()) {
    await tabs.nth(i).click();
    await page.waitForFunction(hash => decodeURIComponent(location.hash) === "#" + hash, route);
    assert.equal(await tabs.nth(i).getAttribute("aria-current"), "page");
  }
});

test("page headings grow without changing controls or support", async () => {
  await toggle(false);
  await open("Explore", "main > h1");
  const title = page.locator("main > h1");
  const old = await title.evaluate(geometry), original = await controls();
  await toggle(true);
  const current = await title.evaluate(geometry);
  assert.equal(current[0], old[0]);
  assert.notEqual(current[7], old[7]);
  assert.ok(await title.evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 44));
  assert.deepEqual(await controls(), original);
  await help().click();
  await page.locator(".mp-help-first").waitFor();
  const support = async () => Promise.all([".mp-help-first", "main > h1", ".bottom-tabs"].map(s => page.locator(s).evaluate(geometry)));
  const after = await support();
  await toggle(false);
  assert.deepEqual(after, await support());
});

test("five readable targets clear the sidebar and page end at standard and double size", async () => {
  await open("Explore", "main > h1 + .lede");
  await toggle(true);
  const issues = [];
  for (const [width, height] of [[280,667],[320,667],[390,844],[640,360],[641,844],[768,844],[844,390],[900,667],[1280,844]]) {
    await page.setViewportSize({ width, height });
    for (const scale of [1, 2]) {
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        const faults = await page.evaluate(async size => {
          document.documentElement.style.fontSize = size * 100 + "%";
          await new Promise(resolve => requestAnimationFrame(resolve));
          const failures = [];
          const nav = document.querySelector(".bottom-tabs");
          const rect = nav.getBoundingClientRect();
          const title = document.querySelector("main > h1");
          const side = document.querySelector(".sidebar").getBoundingClientRect();
          if (title.scrollWidth > title.clientWidth + 1) failures.push("title clips");
          if (innerWidth > 900) return rect.height ? ["desktop changed"] : failures;
          if (rect.left < side.right || rect.right > innerWidth || rect.bottom > innerHeight) failures.push("outside workspace");
          if (parseFloat(getComputedStyle(title.parentElement).paddingBottom) < innerHeight - rect.top) failures.push("last item covered");
          for (const tab of nav.children) {
            const t = tab.getBoundingClientRect(), label = tab.querySelector("span");
            const name = label.textContent;
            if (t.width < 44 || t.height < 44) failures.push(name + " small");
            if (label.scrollWidth > label.clientWidth + 1 || label.clientHeight > parseFloat(getComputedStyle(label).lineHeight) + 1) failures.push(name + " split");
            if (!tab.contains(document.elementFromPoint(t.x + t.width/2, t.y + t.height/2))) failures.push(name + " obscured");
          }
          return failures;
        }, scale);
        if (faults.length) issues.push([width, height, scale, colorScheme, faults]);
      }
    }
  }
  assert.deepEqual(issues, []);
});

test("on its side the page keeps the original bar and title, and upright the bar covers no more of it", async () => {
  await page.emulateMedia({ colorScheme: "light" });
  await open("Explore", "main > h1 + .lede");
  const view = () => page.evaluate(() => {
    const bar = document.querySelector(".bottom-tabs").getBoundingClientRect(), title = document.querySelector("main > h1");
    const send = getComputedStyle(title), room = getComputedStyle(title.parentElement);
    return { bar: { left: bar.left, right: bar.right, top: bar.top }, page: [send.font, send.letterSpacing, title.getBoundingClientRect().height, room.paddingBottom] };
  });
  const wrong = [];
  for (const [width, height] of [[568,320],[640,360],[740,360],[844,390],[900,430],[320,380],[390,450],[320,568],[390,664],[390,844],[412,732],[412,915],[768,1024]]) {
    await page.setViewportSize({ width, height });
    for (const scale of [1, 2]) {
      await page.evaluate(size => { document.documentElement.style.fontSize = size * 100 + "%"; }, scale);
      await toggle(false);
      const original = await view();
      await toggle(true);
      const now = await view(), short = height < 500;
      if (short) try { assert.deepEqual(now.page, original.page); } catch { wrong.push([width, height, scale, "title or room", now.page, original.page]); }
      if (now.bar.top < original.bar.top - .5 || now.bar.left < original.bar.left - .5 || now.bar.right > original.bar.right + .5) wrong.push([width, height, scale, now.bar, original.bar]);
    }
  }
  assert.deepEqual(wrong, []);
});

test("with the phone's own larger letters the bar stays one row and the last button of a page can still be pressed", async () => {
  await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  const wrong = [];
  for (const route of ["Explore", "Companion", "My diary"]) {
    await page.goto(site + "#" + encodeURIComponent(route));
    await page.waitForFunction(hash => decodeURIComponent(location.hash) === "#" + hash, route);
    for (const [width, height] of [[320,568],[360,740],[390,844],[412,915]]) {
      await page.setViewportSize({ width, height });
      for (const letters of [100, 115, 130, 150, 200]) {
        await page.evaluate(size => {
          document.getElementById("letters")?.remove();
          document.head.append(Object.assign(document.createElement("style"), { id: "letters", textContent: `*{-webkit-text-size-adjust:${size}%!important;text-size-adjust:${size}%!important}` }));
        }, letters);
        const view = () => page.evaluate(() => {
          scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
          const bar = document.querySelector(".bottom-tabs"), tops = [...bar.children].map(tab => tab.getBoundingClientRect().top);
          const last = [...document.querySelectorAll("main button, main a")].filter(el => el.getClientRects().length).at(-1), r = last.getBoundingClientRect();
          return { top: bar.getBoundingClientRect().top, rows: new Set(tops.map(Math.round)).size, last: r.bottom <= bar.getBoundingClientRect().top + .5 && last.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
        });
        await toggle(false);
        const original = await view();
        await toggle(true);
        const now = await view();
        const cut = await page.locator(".bottom-tab > span").evaluateAll(names => names.filter(name => name.scrollWidth > name.clientWidth + 1).map(name => name.textContent));
        if ((letters <= 150 || width >= 390) && cut.length) wrong.push([route, width, height, letters, "cut", cut]);
        if (now.rows !== 1 || now.top < original.top - .5 || (original.last && !now.last)) wrong.push([route, width, height, letters, now, original]);
      }
    }
  }
  await page.evaluate(() => document.getElementById("letters")?.remove());
  assert.deepEqual(wrong, []);
});

test("keyboard focus follows the original tab order and remains visible", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  await open("Today", ".today-greeting");
  await toggle(true);
  const tabs = page.locator(".bottom-tab");
  await tabs.first().focus();
  for (let i = 1; i < 5; i++) {
    await page.keyboard.press("Tab");
    assert.ok(await tabs.nth(i).evaluate(el => el === document.activeElement
      && el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none"));
  }
  await page.keyboard.press("Enter");
  await page.locator(".mp-companion-page").waitFor();
});

test("only page titles change type, with Today and support left alone", async () => {
  const { HASH_ROUTES } = await import("../../src/qa/page-inventory.js");
  const misses = [];
  for (const { route } of HASH_ROUTES) {
    await page.goto(site + "#" + encodeURIComponent(route));
    await page.waitForFunction(hash => decodeURIComponent(location.hash) === "#" + hash, route);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const heading = page.locator("main h1:visible").first();
    const title = await heading.innerText();
    const expected = !["Today", "Get support"].includes(route);
    await toggle(false);
    const previous = await heading.evaluate(el => getComputedStyle(el).fontFamily);
    await toggle(true);
    assert.equal(await heading.innerText(), title, route);
    if ((previous !== await heading.evaluate(el => getComputedStyle(el).fontFamily)) !== expected) misses.push(route);
  }
  assert.deepEqual(misses, []);
});
