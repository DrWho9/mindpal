import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { HASH_ROUTES, encodeRouteHash } from "../../src/qa/page-inventory.js";
import { BASE_STORAGE_KEY, BASE_WINDOW_KEY, SUGGESTED_COMPANION_BASE } from "../../src/companion/client.js";
import { ritualChapterTarget } from "../../src/today/team-ritual.js";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const root = new URL("../../", import.meta.url);
const site = "https://app.example.test";
const app = site + "/mindpal/";
const other = "https://outside.example.test";
const chat = new URL(SUGGESTED_COMPANION_BASE).origin;
const chapter = ritualChapterTarget({ lane: "christian", verse: { reference: "Psalms 1" } }).fetchUrl;
const reading = new URL(chapter).origin;
const headers = { "access-control-allow-origin": site, "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, OPTIONS" };
const rooms = [
  ["Companion", "#companion-message", '[data-mp-cta="companion-send"]'],
  ["Reflect", "#mp-reflect-input", '.mp-reflect-composer button[type="submit"]'],
  ["Body, food and wellbeing", "#mp-appoint-input", '.mp-appoint-chat .mp-reflect-composer button[type="submit"]'],
];
let browser, profile;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.MINDPAL_CHROME,
    args: ["--disable-background-networking", "--disable-gpu"] });
});
after(async () => browser?.close());

// Every request is fulfilled locally or aborted, including requests to approved services.
async function session({ base, via, offline = false } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: "block", storageState: profile, offline });
  const calls = [], unexpected = [], violations = [], errors = [];
  await ctx.route("**/*", async route => {
    const req = route.request();
    const {origin, pathname} = new URL(req.url());
    calls.push([origin, pathname, req.method()]);
    if (origin === chat && pathname.startsWith("/api/companion/")) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (pathname.endsWith("/status")) return route.fulfill({ headers, json: { available:true, model:"mock", medicalKey:true } });
      if (pathname.endsWith("/chat") && req.method() === "POST") {
        const { requestId, policyVersion } = req.postDataJSON();
        return route.fulfill({ headers, json: { requestId, policyVersion, kind:"reply", reply:"Synthetic reply.", modelDisclosure:"Example" } });
      }
    }
    if (origin === reading && req.method() === "GET") {
      return route.fulfill({ headers, json: { verses:[{ verse:1, text:"Synthetic chapter." }] } });
    }
    if (origin === site && pathname.startsWith("/mindpal/") && req.method() === "GET") {
      const rel = pathname.slice("/mindpal/".length) || "index.html";
      if (rel.startsWith("api/companion/")) return route.fulfill({ json:{ available:false } });
      if (rel.startsWith("mock-media/")) return route.fulfill({ status:204 });
      if (/^[A-Za-z0-9._/-]+$/.test(rel) && !rel.includes("..") && !rel.startsWith("/")) {
        const file = new URL(rel, root);
        if (existsSync(file)) return route.fulfill({ path:file.pathname });
      }
      return route.fulfill({status:404});
    }
    unexpected.push(origin);
    return route.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror", err => errors.push(err.name));
  await page.exposeFunction("recordRule", (directive, origin) => violations.push([directive, origin]));
  await page.addInitScript(({base, via, storage, key, offline}) => {
    // The simulated link state is independent of the network-isolated test process.
    Object.defineProperty(Navigator.prototype, "onLine", {get:() => !offline});
    window.addEventListener("securitypolicyviolation", e => {
      if (e.effectiveDirective === "connect-src") window.recordRule(e.effectiveDirective, new URL(e.blockedURI).origin);
    });
    localStorage.setItem("mindpal.ageGateAdult.v1", "1");
    if (via === "stored") localStorage.setItem(storage, base);
    if (via === "window") window[key] = base;
  }, {base, via, storage:BASE_STORAGE_KEY, key:BASE_WINDOW_KEY, offline});
  async function open(name) {
    const query = new URLSearchParams({view:name});
    if (via === "link") query.set("companionBase",base);
    await page.goto(app + "?" + query + encodeRouteHash(name));
    await page.waitForFunction(() => document.querySelector("#root")?.innerText.length > 20);
  }
  return { page, open, calls, unexpected, violations, errors, close:() => ctx.close() };
}

test("the page has exactly the approved connection sources and the correct offline revision", () => {
  const html = readFileSync(new URL("index.html",root), "utf8");
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1].replaceAll("&#39;", "'");
  assert.equal(reading, "https://bible-api.com");
  assert.equal(chat, "https://mindpal-companion.steps2life-and-flawless-aesthestics.workers.dev");
  assert.ok(policy.includes("connect-src 'self' " + reading + " " + chat + "; worker-src "));
  assert.deepEqual(policy.split(";").map(s => s.trim()).filter(d => d.startsWith("connect-src ")),
    ["connect-src 'self' " + reading + " " + chat]);
  const revision = createHash("md5").update(html).digest("hex");
  assert.ok(readFileSync(new URL("sw.js",root),"utf8").includes('{url:"index.html",revision:"' + revision + '"}'));
});

test("Chromium enforces the default boundary before any mock handler receives an unapproved request", async () => {
  const s = await session();
  try {
    await s.open("Today");
    const outcome = await s.page.evaluate(async origin => {
      try { await fetch(origin + "/fixture"); } catch { return "closed"; }
      return "open";
    }, other);
    assert.equal(outcome, "closed");
    assert.deepEqual(s.unexpected, []);
    await s.page.waitForFunction(() => document.readyState === "complete");
    assert.deepEqual(s.violations, [["connect-src",other]]);
  } finally { await s.close(); }
});

async function localProfile() {
  if (profile) return;
  const s = await session();
  try {
    await s.open("Today");
    const p = s.page;
    await p.locator("#mp-signin-name").fill("QA");
    await p.locator("#mp-signin-user").fill("qa-safety");
    await p.locator("#mp-signin-pass").fill(crypto.randomUUID());
    for (const name of ["Create local profile","No religion / prefer secular","Continue with a secular space","40–49","Man","Continue"]) {
      await p.getByRole("button", {name, exact:name.length < 9}).click();
    }
    await p.locator(".today-greeting").waitFor();
    assert.deepEqual(s.unexpected, []);
    profile = await p.context().storageState();
  } finally { await s.close(); }
}

for (const via of ["stored", "link", "window"]) {
  test("the three chat views keep unapproved " + via + " settings local", async () => {
    await localProfile();
    const s = await session({via, base:other});
    try {
      for (const [name, input, send] of rooms) {
        const count = s.violations.length;
        await s.open(name);
        await s.page.locator(input).waitFor();
        await s.page.waitForFunction(() => !document.querySelector(".is-checking"));
        await s.page.locator(input).fill("A synthetic test note.");
        const submit = s.page.locator(send + ":visible").last();
        await submit.click();
        assert.ok(s.violations.slice(count).some(([,origin]) => origin === other), name);
        assert.deepEqual(s.unexpected, []);
        assert.ok(!s.calls.some(([,path,method]) => method === "POST" || path.endsWith("/status")));
      }
      assert.deepEqual(s.errors, []);
    } finally { await s.close(); }
  });
}

test("approved mock status and replies work in each chat view", async () => {
  await localProfile();
  const s = await session({ via:"stored", base:chat });
  try {
    for (const [name,input,send] of rooms) {
      await s.open(name);
      await s.page.locator(input).waitFor();
      await s.page.getByText(/on \(mock\)/).filter({visible:true}).first().waitFor();
      await s.page.locator(input).fill("A synthetic test note.");
      await s.page.locator(send + ":visible").last().click();
      await s.page.locator('[role="log"]:visible').getByText(/Synthetic reply\.$/).first().waitFor();
    }
    assert.equal(s.calls.filter(([origin,,method]) => method === "POST" && origin === chat).length, rooms.length);
    assert.deepEqual([s.violations,s.unexpected,s.errors], [[],[],[]]);
  } finally { await s.close(); }
});

test("mock chapter, local image and media requests use the existing page rules", async () => {
  const s = await session();
  try {
    await s.open("Today");
    const result = await s.page.evaluate(async url => {
      const response = await fetch(url);
      const image = new Image();
      image.src = "/mindpal/icon.svg";
      await image.decode();
      for (const tag of ["audio","video"]) {
        const media = document.createElement(tag);
        media.preload = "auto";
        media.src = "/mindpal/mock-media/" + tag;
        document.body.append(media);
        media.load();
      }
      return [(await response.json()).verses[0].text, image.naturalWidth > 0];
    }, chapter);
    assert.deepEqual(result, ["Synthetic chapter.",true]);
    await s.page.waitForFunction(() => [...document.querySelectorAll("audio,video")]
      .filter(e => e.src.includes("/mock-media/") && e.error).length === 2);
    for (const type of ["audio","video"]) assert.ok(s.calls.some(([,path]) => path.endsWith("/mock-media/" + type)));
    assert.deepEqual([s.violations,s.unexpected,s.errors], [[],[],[]]);
  } finally { await s.close(); }
});

test("the route inventory opens from the local shell with no third connection origin", async () => {
  await localProfile();
  const s = await session({ offline:true });
  try {
    await s.open("Today");
    // The deployed router also recognises these three entries outside the QA inventory.
    const routes = new Set([...HASH_ROUTES.map(item => item.route), "Profile", "Mens health", "Appointment Questions"]);
    for (const route of routes) {
      await s.page.evaluate(to => {location.hash = to;}, route);
      await s.page.waitForFunction(to => decodeURIComponent(location.hash.slice(1)) === to &&
        document.querySelector("#root")?.innerText.length > 40, route);
      await s.page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.doesNotMatch(await s.page.locator("#root").innerText(), /Sign in to begin/, route);
      assert.deepEqual([s.violations,s.unexpected,s.errors], [[],[],[]], route);
    }
    assert.ok(s.calls.every(([origin]) => origin === site));
  } finally { await s.close(); }
});
