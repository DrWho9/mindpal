import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";
import { guardWords } from "../src/today/win-photos.js";

/** MindPal changes to its newest version by itself, but never takes anything away. A made-up page and clock; tests/app-update/ does it in Chrome. */
const file = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const source = file("registerSW.js");

function target(extra = {}) {
  const heard = {};
  return Object.assign({
    addEventListener(kind, run) { (heard[kind] ??= []).push(run); },
    say(kind, event = {}) {
      const said = { type: kind, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...event };
      for (const run of heard[kind] ?? []) run(said);
      return said;
    },
  }, extra);
}

/** MindPal's own few lines that speak for what it keeps only until a reload, with a made-up window. */
const ux = file("src/patches/owner-ux.inject.js");
const keepWhile = (window) => vm.runInNewContext(`${ux.match(/function mpKeepWhile\(e\)\{[\s\S]*?\n\}/)[0]}; mpKeepWhile`, { window });
const built = () => file(file("index.html").match(/assets\/index-[a-z0-9]+\.js/)[0]);

/** An element as far as the script looks at one. */
const el = (kind, more = {}) => ({
  isConnected: true, value: "", kind, ...more,
  matches(rule) {
    if (rule === 'input[type="file"]') return kind === "file";
    return kind === "textarea" || kind === "text";
  },
});

function open({ href = "https://x.test/mindpal/#Today", controller = { v: 1 }, updateFails = false } = {}) {
  let now = 1_000_000;
  const shown = new Set();
  const media = [];
  const hours = [];
  const moves = [];
  let looks = 0;
  const reg = { update: () => { looks += 1; return updateFails ? Promise.reject(new Error("offline")) : Promise.resolve(); } };
  const shell = target({ controller, register: async () => reg, getRegistration: async () => reg });
  const url = new URL(href);
  const location = {
    get href() { return url.href; }, get hash() { return url.hash; },
    replace: (to) => moves.push(to), reload: () => moves.push("reload"),
  };
  const document = target({
    hidden: false,
    querySelector: (rules) => rules.split(/,\s*(?=[.[a-z])/).find((rule) => shown.has(rule)) ?? null,
    querySelectorAll: () => media,
  });
  const window = target({ speechSynthesis: { speaking: false, pending: false } });
  window.dispatchEvent = (event) => { event.defaultPrevented = window.say(event.type).defaultPrevented; };
  const history = { state: null };
  class Event { constructor(type) { this.type = type; } }
  vm.runInNewContext(source, {
    navigator: { serviceWorker: shell }, window, document, location, history, URL, Event, Set, decodeURIComponent,
    Date: { now: () => now }, setInterval: (run, ms) => hours.push({ run, ms }),
  });
  const app = {
    shell, window, document, history, shown, media, moves, hours, url,
    looks: () => looks,
    pass: (ms) => { now += ms; },
    update() { shell.controller = { v: Math.random() }; shell.say("controllerchange"); },
    away() { document.hidden = true; document.say("visibilitychange"); },
    back() { document.hidden = false; document.say("visibilitychange"); },
    /** In the background a new version came in; now the person is back. */
    updatedWhileAway() { app.away(); app.update(); app.back(); },
    touch: () => window.say("pointerdown", { target: el("button") }),
    type(box, value) { box.value = value; window.say("keydown", { target: box }); window.say("input", { target: box }); },
  };
  return app;
}
const settle = () => new Promise((done) => setTimeout(done, 5));

describe("Looking for a new version", () => {
  it("looks when MindPal opens, when it comes back and once an hour, never twice in a minute", async () => {
    const app = open();
    app.window.say("load");
    await settle();
    assert.equal(app.looks(), 1);
    app.away(); app.back(); await settle();
    assert.equal(app.looks(), 1);
    app.pass(61_000); app.away(); app.back(); await settle();
    assert.equal(app.looks(), 2);
    assert.deepEqual(app.hours.map((h) => h.ms), [3_600_000]);
    app.pass(3_600_000); app.hours[0].run(); await settle();
    assert.equal(app.looks(), 3);
    app.away(); app.pass(3_600_000); app.hours[0].run(); await settle();
    assert.equal(app.looks(), 3, "not while MindPal is out of sight");
  });
  it("looks when the browser brings back a page it had put aside, and not when a page simply opens", async () => {
    const app = open(); app.window.say("load"); await settle();
    app.pass(61_000); app.window.say("pageshow", { persisted: false }); await settle();
    assert.equal(app.looks(), 1);
    app.window.say("pageshow", { persisted: true }); await settle();
    assert.equal(app.looks(), 2);
  });
  it("stays quiet with no network", async () => {
    const app = open({ updateFails: true });
    app.window.say("load"); app.pass(61_000); app.away(); app.back();
    await settle();
    assert.equal(app.looks(), 2);
    assert.deepEqual(app.moves, []);
  });
});

describe("Changing to the new version", () => {
  it("does it at once when MindPal has just opened and nobody has touched it", () => {
    const app = open(); app.update();
    assert.deepEqual(app.moves, ["https://x.test/mindpal/?cb=shell-v8#Today"]);
  });
  it("does it when MindPal comes back to the front, once", () => {
    const app = open({ href: "https://x.test/mindpal/?cb=shell-v8#Today" });
    app.touch(); app.updatedWhileAway(); app.back(); app.update();
    assert.deepEqual(app.moves, ["reload"]);
  });
  it("waits for the return when the new version comes while MindPal is out of sight", () => {
    const app = open(); app.away(); app.update();
    assert.deepEqual(app.moves, []);
    app.back(); assert.equal(app.moves.length, 1);
  });
  it("sees a new version that came in while the phone had MindPal asleep, with nothing said", () => {
    const app = open(); app.touch(); app.away(); app.shell.controller = { v: 2 }; app.back();
    assert.equal(app.moves.length, 1);
  });
  it("waits while somebody is using it, then changes the next time they come back", () => {
    const app = open(); app.touch(); app.update();
    assert.deepEqual(app.moves, []);
    app.away(); assert.deepEqual(app.moves, [], "never while it's out of sight");
    app.back(); assert.equal(app.moves.length, 1);
  });
  it("does nothing the first time ever, and changes for the version after that", () => {
    const app = open({ controller: null }); app.update();
    assert.deepEqual(app.moves, []);
    app.updatedWhileAway();
    assert.equal(app.moves.length, 1);
  });
  it("does nothing when nothing is new", () => {
    const app = open(); app.away(); app.back();
    assert.deepEqual(app.moves, []);
  });
});

describe("Nothing is taken away", () => {
  const waits = (name, set, free) => it(name, () => {
    const app = open(); set(app); app.updatedWhileAway();
    assert.deepEqual(app.moves, [], "it waits");
    if (!free) return;
    free(app); app.away(); app.back();
    assert.equal(app.moves.length, 1, "and changes once it's free");
  });
  const box = el("textarea");
  waits("half-typed words", (app) => app.type(box, "A quiet wal"), () => { box.value = ""; });
  const goal = el("text");
  waits("words in a box that then goes", (app) => app.type(goal, "Walk"), () => { goal.isConnected = false; });
  waits("words in a box made to be written in", (app) => app.type(el("div", { isContentEditable: true, textContent: "Hello" }), ""));
  waits("a choice made on the page", (app) => app.window.say("change", { target: el("select", { value: "a" }) }));
  const half = new Map([["a", "A quiet walk, made up"]]);
  waits("a win's changed words that aren't saved, with its sheet gone after Need support? or Back", (app) => guardWords(app.window, half), () => half.clear());
  const step4 = { current: "A quiet wal" };
  waits("words half typed in step 4, with its box shut", (app) => keepWhile(app.window)(() => step4.current), () => { step4.current = ""; });
  const notes = new Map([["a", { body: "Made-up note" }]]);
  waits("a diary note saved for this session only, with Today open", (app) => keepWhile(app.window)(() => notes.size), () => notes.clear());
  waits("diary words MindPal itself guards", (app) => app.window.addEventListener("beforeunload", (event) => event.preventDefault()));
  for (const page of ["Companion", "Journal", "Get support", "Solitaire"]) {
    waits(`the ${page} page`, (app) => { app.url.hash = encodeURIComponent(page); }, (app) => { app.url.hash = "Today"; });
  }
  waits("a page address that can't be read", (app) => { app.url.hash = "%E0%A4%A"; });
  waits("the look back at wins", (app) => { app.history.state = { mpWins: { view: "tonight" } }; }, (app) => { app.history.state = null; });
  for (const rule of ["dialog[open]", '[role="dialog"]', '[aria-modal="true"]', ".urgent-box", '[role="alert"]:not([hidden]):not(:empty)',
    '.mp-listen-play[aria-pressed="true"]', '[data-w="photo-say"]:not([hidden])', '[data-w="save"]:disabled', ".onboarding > h2"]) {
    waits(`while ${rule} is there`, (app) => app.shown.add(rule), (app) => app.shown.delete(rule));
  }
  waits("sound or film that plays", (app) => app.media.push({ paused: false, ended: false }), (app) => { app.media[0].paused = true; });
  waits("words being read out", (app) => { app.window.speechSynthesis.speaking = true; }, (app) => { app.window.speechSynthesis.speaking = false; });

  it("a photo that is still on its way from the camera", () => {
    const app = open(); const camera = el("file");
    app.touch(); app.window.say("click", { target: camera });
    app.updatedWhileAway();
    assert.deepEqual(app.moves, [], "the camera has shut, the photo isn't here yet");
    app.window.say("change", { target: camera });
    app.shown.add('[data-w="preview"]:not([hidden])');
    app.away(); app.back();
    assert.deepEqual(app.moves, [], "the photo is there and not saved");
    app.shown.clear(); app.away(); app.back();
    assert.equal(app.moves.length, 1, "saved");
  });
  it("a photo list that was shut again, whether the browser says so or not", () => {
    for (const says of [true, false]) {
      const app = open(); const list = el("file");
      app.window.say("click", { target: list }); app.updatedWhileAway();
      if (says) app.window.say("cancel", { target: list }); else app.touch();
      app.away(); app.back();
      assert.equal(app.moves.length, 1);
    }
  });
});

describe("What counts as a touch", () => {
  for (const kind of ["pointerdown", "keydown", "click", "wheel"]) it(`a ${kind} alone`, () => {
    const app = open(); app.window.say(kind, { target: el("button") }); app.update();
    assert.deepEqual(app.moves, []);
    app.away(); app.back();
    assert.equal(app.moves.length, 1);
  });
});

describe("A win's changed words", () => {
  it("never put a browser question in front of anybody: only MindPal's own update hears the answer", () => {
    const { window } = open(); guardWords(window, new Map([["a", "words"]]));
    assert.equal(window.say("beforeunload", { isTrusted: true }).defaultPrevented, false);
    assert.equal(window.say("beforeunload").defaultPrevented, true);
  });
  it("are guarded from the moment they differ, and no longer once they're saved, taken back or the win is removed", () => {
    const wins = file("src/today/win-photos.js");
    assert.ok(wins.includes("guardWords(root, half);"));
    assert.ok(wins.includes("if (box.value === win.text) half.delete(win.id); else half.set(win.id, box.value);"));
    assert.ok(wins.includes("const close = () => { half.delete(win.id);"));
    assert.ok(wins.includes("half.delete(win.id);\n          await drawDay("));
  });
});

describe("What MindPal keeps only until a reload", () => {
  it("speaks only to MindPal's own update, only while there is some, and stops when its page goes", () => {
    const heard = []; const window = { addEventListener: (kind, run) => heard.push([kind, run]), removeEventListener: (kind, run) => heard.splice(heard.findIndex(([k, r]) => k === kind && r === run), 1) };
    const held = { current: "A quiet wal" }; const stop = keepWhile(window)(() => held.current);
    const asked = (isTrusted) => { let stopped = false; for (const [, run] of heard) run({ isTrusted, preventDefault: () => { stopped = true; } }); return stopped; };
    assert.equal(asked(false), true);
    assert.equal(asked(true), false, "a real leaving or a call is never asked about");
    held.current = "";
    assert.equal(asked(false), false);
    stop();
    assert.deepEqual(heard, []);
  });
  it("is step 4's words", () => {
    assert.equal(ux.split("(0,_.useEffect)(()=>mpKeepWhile(()=>half.current),[]);").length, 2);
    assert.ok(ux.includes("onOpenJournal:T,half})"));
  });
  it("is diary notes, chosen goals, faith choices, appointment questions and speakers, each asked at the place that holds it", () => {
    // scripts/build.mjs puts these into the program, each at one place only, and scripts/verify.mjs looks for them there.
    const build = file("scripts/build.mjs");
    for (const [place, says] of [
      ["F=(0,_.useRef)(null);", "mpKeepWhile(()=>Pi.memory.size||mpStepsKept(Ue)||h.enabled),[h]);let[mpAuthed,"],
      ["[T,E]=(0,_.useState)(!1);", "mpKeepWhile(()=>o.length||i||m),[o,i,m]);function D(){h(!1),p(!1),v(`Sample appointment document`)"],
      ["i=(0,_.useRef)(n);i.current=n;", "mpKeepWhile(()=>n.ids.length&&!n.remembered),[n]);\","],
    ]) assert.equal(build.split(`${place}(0,_.useEffect)(()=>${says}`).length, 2, says);
    const app = built();
    // The notes of one session are the diary's own list, whichever way of saving is chosen just now.
    assert.ok(app.includes("var Pi=new fi,") && app.includes("if(this.mode===`session`){let t=this.make(e,e.id?this.memory.get(e.id):void 0);return this.memory.set(t.id,t)"));
  });
  it("is goals and their settings while they aren't saved on the phone, and nothing once they are, or are removed", () => {
    const kept = vm.runInNewContext(`${ux.match(/function mpStepsKept\(e\)\{[\s\S]*?\n\}/)[0]}; mpStepsKept`);
    const store = (steps, more = {}) => ({ savedOnDevice: false, memory: { capacity: "", steps, reminders: { enabled: false } }, ...more });
    assert.equal(!!kept(store([])), false);
    assert.equal(!!kept(store([{ status: "chosen", text: "Made up" }])), true);
    assert.equal(!!kept(store([{ status: "completed", text: "Made up" }])), true);
    assert.equal(!!kept(store([{ status: "removed", text: "" }])), false);
    assert.equal(!!kept(store([{ status: "chosen", text: "Made up" }], { savedOnDevice: true })), false);
    assert.equal(!!kept({ savedOnDevice: false, memory: { capacity: "a little", steps: [], reminders: { enabled: false } } }), true);
    assert.equal(!!kept({ savedOnDevice: false, memory: { capacity: "", steps: [], reminders: { enabled: true } } }), true);
  });
});

describe("The names it looks for", () => {
  it("are the ones the win card and the player use", () => {
    const wins = file("src/today/win-photos.js");
    for (const name of ["preview", "photo-say", "save"]) assert.ok(wins.includes(`data-w="${name}"`), name);
    assert.ok(wins.includes("mpWins"));
    const player = file("src/patches/listen-player.inject.js");
    assert.ok(player.includes("className:`mp-listen-play`") && player.includes('"aria-pressed":playing'));
    assert.ok(file("src/patches/reflect-chat.inject.js").includes("urgent-box"));
    // "You can still reach support." is the only smaller title on MindPal's first page.
    const app = file(file("index.html").match(/assets\/index-[a-z0-9]+\.js/)[0]);
    const first = app.slice(app.indexOf("className:`onboarding`"));
    assert.equal(first.indexOf("`h2`"), first.indexOf("`h2`,{children:e(`welcome.youngTitle`)}"));
  });
});
