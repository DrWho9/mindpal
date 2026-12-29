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
// Isolated candidate on the unmodified public app. "built" exercises the app's own
// assets instead, for the initial reproduction and the eventual joined check.
const built = process.env.MINDPAL_C_BUILT === "1";
const candidate = built ? "" : readFileSync(path("src/patches/support-scroll.css"), "utf8");
let browser, page;
const outside = [], errors = [], calls = [];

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
    if (!address.startsWith(site)) {
      outside.push(address);
      return route.abort();
    }
    const file = path(new URL(address).pathname.slice("/mindpal/".length) || "index.html");
    return file.startsWith(path(".")) && existsSync(file) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.exposeFunction("recordBlockedCall", () => calls.push("blocked"));
  await page.addInitScript(() => {
    localStorage.setItem("mindpal.ageGateAdult.v1", "1");
    document.addEventListener("click", event => {
      if (event.target.closest('a[href^="tel:"]')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.recordBlockedCall();
      }
    }, true);
  });
  await page.goto(site + "#Today");
  // Each run creates a synthetic profile in this isolated, nonpersistent context.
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
  assert.deepEqual(calls, []);
  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
});

const screens = [[641, 640], [700, 560], [844, 390], [900, 667], [901, 700], [1180, 768], [1280, 720]];
const pages = [["Explore", "main > h1"], ["Feelings", ".feelings-space"], ["My diary", ".mp-lane-journal"]];
const help = () => page.locator(".topbar .top-help");

async function open(name, selector, width, height, scale) {
  await page.setViewportSize({ width, height });
  await page.goto(site + "?scroll-check=" + encodeURIComponent(name + scale) + "#" + encodeURIComponent(name));
  await page.locator(selector).first().waitFor();
  if (candidate) {
    const sheet = await page.addStyleTag({ content: candidate });
    await sheet.evaluate(el => el.setAttribute("data-candidate", ""));
  }
  // Scale computed sizes together so pixels and inherited sizes both double, exactly once.
  if (scale === 2) await page.evaluate(() => {
    const sizes = [document.body, ...document.body.querySelectorAll("*")].map(el => [el, parseFloat(getComputedStyle(el).fontSize)]);
    for (const [el, size] of sizes) el.style.fontSize = size * 2 + "px";
  });
}

async function scroll(fraction) {
  return page.evaluate(async f => {
    const distance = document.scrollingElement.scrollHeight - innerHeight;
    scrollTo({ left: 0, top: distance * f, behavior: "instant" });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return scrollY;
  }, fraction);
}

// A bounding box alone can pass when the control is under another element.
function inspect(button) {
  const box = button.getBoundingClientRect(), bar = button.closest(".topbar").getBoundingClientRect();
  const sidebar = document.querySelector(".sidebar").getBoundingClientRect();
  const wrong = [];
  if (button.innerText.replace(/\s+/g, " ").trim() !== "Need support?") wrong.push("wording");
  if (button.disabled || button.closest("[inert]")) wrong.push("disabled");
  if (bar.top < -1 || bar.bottom > innerHeight || box.top < bar.top || box.bottom > bar.bottom ||
      box.left < Math.max(0, sidebar.right) || box.right > innerWidth) wrong.push("off screen");
  if (button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1) wrong.push("clipped");
  for (const neighbor of button.closest(".topbar").querySelectorAll(".breadcrumb, .privacy, .profile, button:not(.top-help)")) {
    const r = neighbor.getBoundingClientRect();
    if (r.width && r.height && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top) {
      wrong.push("overlapping controls");
    }
  }
  if (box.height < 44) wrong.push("small target");
  for (const x of [.1, .5, .9]) for (const y of [.2, .5, .8]) {
    if (!button.contains(document.elementFromPoint(box.x + x * box.width, box.y + y * box.height))) wrong.push("covered");
  }
  return [...new Set(wrong)];
}

for (const [name, selector] of pages) {
  for (const scale of [1, 2]) test(name + " scroll and overlap at " + scale + "x", async () => {
    await open(name, selector, 700, 560, scale);
    const misses = [];
    for (const [width, height] of screens) {
      await page.setViewportSize({ width, height });
      for (const fraction of [0, .5, 1]) {
        const y = await scroll(fraction);
        const failures = await help().evaluate(inspect);
        if (fraction && !y) failures.push("not scrolled");
        if (failures.length) misses.push([width, fraction, failures.join(",")]);
      }
    }
    assert.equal(misses.length, 0, JSON.stringify(misses));
  });
}

test("keyboard focus clears the header, and Enter opens the existing Help page", async () => {
  await open("Explore", "main > h1", 844, 390, 2);
  await scroll(.5);
  const next = page.locator("main button:visible").first();
  await next.focus();
  await next.evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  assert.ok(await next.evaluate(el => el === document.activeElement &&
    el.getBoundingClientRect().top >= document.querySelector(".topbar").getBoundingClientRect().bottom + 7));
  await scroll(.5);
  await help().evaluate(el => el.focus({ preventScroll: true }));
  assert.deepEqual(await help().evaluate(inspect), []);
  assert.ok(await help().evaluate(el => el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none"));
  await page.keyboard.press("Enter");
  await page.locator(".mp-help-first").waitFor();
  assert.equal(decodeURIComponent(new URL(page.url()).hash), "#Get support");
  await page.waitForFunction(() => {
    const bar = document.querySelector(".topbar").getBoundingClientRect();
    const bottom = document.querySelector(".bottom-tabs").getBoundingClientRect();
    const links = [...document.querySelectorAll(".mp-help-first > *")];
    return links.length >= 2 && links.every(el => {
      const r = el.getBoundingClientRect();
      return r.top >= bar.bottom && r.bottom <= (bottom.height ? bottom.top : innerHeight)
        && el.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
    });
  });
});

test("a real pointer press at the scrolled position opens Help once", async () => {
  await open("Feelings", ".feelings-space", 641, 640, 2);
  await scroll(.5);
  assert.deepEqual(await help().evaluate(inspect), []);
  const r = await help().boundingBox();
  await page.mouse.click(r.x + r.width/2, r.y + r.height/2);
  await page.locator(".mp-help-first").waitFor();
  assert.equal(await page.locator(".mp-help-first").count(), 1);
  assert.equal(decodeURIComponent(new URL(page.url()).hash), "#Get support");
});

test("the original sticky phone header and open dialogs keep their own layout", async () => {
  await open("Explore", "main > h1", 640, 360, 1);
  await scroll(.5);
  const geometry = () => page.evaluate(() => {
    const bar = document.querySelector(".topbar");
    return [bar, bar.querySelector(".top-help"), bar.querySelector(".breadcrumb")].map(el => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height, getComputedStyle(el).backgroundColor];
    });
  });
  const phone = await geometry();
  assert.equal(phone[0][1], 0);
  assert.equal(phone[0][3], 64);
  if (candidate) {
    await page.evaluate(() => document.querySelector("style[data-candidate]").remove());
    assert.deepEqual(await geometry(), phone);
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await page.evaluate(() => {
    const dialog = document.createElement("dialog");
    dialog.textContent = "Made-up dialog";
    document.querySelector(".workspace").append(dialog);
    dialog.show();
  });
  const dialogBar = await geometry();
  assert.equal(dialogBar[0][1], 0);
  if (candidate) {
    await page.addStyleTag({ content: candidate });
    assert.deepEqual(await geometry(), dialogBar);
  }
  assert.deepEqual(await help().evaluate(inspect), []);
});
