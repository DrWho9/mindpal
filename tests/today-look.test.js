import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { addTodayLook, addTodayLookFonts, addTodayLookStyles } from "../src/today-look/build-step.mjs";
import { cssSky, skyFor, STEP_X, sunAt } from "../src/today-look/sky.js";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
/** The app's own source for Today, so these hold whatever the last build was. */
const app = read("src/patches/owner-ux.inject.js");
const css = read("src/patches/styles.css");
const sw = read("sw.js").replace(/\{url:"fonts\/[^}]*\},/g, "");
const on = { on: true };
const off = { on: false };

describe("the new look of Today, in the build", () => {
  it("hands back exactly what it was given while it is off", () => {
    assert.equal(addTodayLook(app, off), app);
    assert.equal(addTodayLookStyles(css, off), css);
    assert.equal(addTodayLookFonts(sw, off), sw);
  });

  it("changes three places in the app and no other", () => {
    const next = addTodayLook(app, on);
    const start = next.indexOf("var mpSky29=");
    const end = next.indexOf("function Rr({name:e,");
    const rest = next.slice(0, start) + next.slice(end);
    const greeting = app.slice(app.indexOf("(0,A.jsxs)(`header`,{className:`today-greeting`"), app.indexOf("(0,A.jsx)(mpWinsPanel,{variant:`winOfDay`})")).replace(/,\s*$/, "");
    assert.equal(rest.replace("mpLook29Open=F;", "").replace("(0,A.jsx)(mpLook29Top,{name:c})", () => greeting), app);
  });

  it("stops the build when a place it joins has changed or is there twice", () => {
    for (const at of ["function Rr({name:e,", "children:`TODAY`", "let S=mpIndividualGrowth.nextGrowthStep(n);"]) {
      assert.throws(() => addTodayLook(app.replace(at, ""), on), /expected 1 place to join, found 0/);
    }
    assert.throws(() => addTodayLook(`${app}function Rr({name:e,`, on), /found 2/);
    assert.throws(() => addTodayLookFonts("nothing here", on), /offline list/);
  });

  it("adds styles that count only while Today is open, and calls no outside address", () => {
    const added = addTodayLookStyles(css, on).slice(css.length).replace(/\/\*[\s\S]*?\*\//g, "").replace(/@font-face\{[^}]*\}/g, "");
    const rules = [...added.matchAll(/([^{}]+)\{/g)].flatMap((m) => (m[1].trim().startsWith("@") ? [] : m[1].replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, "").split(",")));
    assert.ok(rules.length > 60);
    for (const rule of rules) assert.match(rule.trim(), /^\.(mp-look-29|mp29-|is-tight \.mp29-|is-evening \.mp29-)/);
    assert.doesNotMatch(read("src/patches/today-look.css") + read("src/patches/today-look.inject.js") + read("src/today-look/sky.js"), /https?:\/\/|\/\/fonts/);
  });

  it("writes nothing to the phone", () => {
    assert.doesNotMatch(read("src/patches/today-look.inject.js") + read("src/today-look/sky.js"), /setItem|removeItem|saveGrowth|saveDay|markGrowth|markStep|indexedDB|fetch\(/);
  });

  it("keeps its two fonts for use without internet, with their licence, and asks for them once", () => {
    const next = addTodayLookFonts(sw, on);
    for (const name of ["newsreader", "figtree"]) {
      assert.equal(next.split(`fonts/${name}-latin.woff2`).length, 2);
      assert.equal(readFileSync(new URL(`../fonts/${name}-latin.woff2`, import.meta.url)).toString("latin1", 0, 4), "wOF2");
    }
    assert.equal(addTodayLookFonts(next, on), next);
    assert.match(read("fonts/OFL.txt"), /Newsreader Project Authors[\s\S]+Figtree Project Authors[\s\S]+SIL OPEN FONT LICENSE Version 1\.1/);
  });
});

describe("the sky", () => {
  const light = (rgb) => {
    const [r, g, b] = rgb.match(/\d+/g).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const cream = 0.956;
  const ink = light("rgb(11,36,64)");
  const inkBelow = light("rgb(6,44,61)");
  const reads = (words, back) => (Math.max(words, back) + 0.05) / (Math.min(words, back) + 0.05);
  const over = (under, top, part) => under.map((v, i) => Math.round(v * (1 - part) + top[i] * part));

  it("starts the sun under the horizon and lifts it at every step", () => {
    const heights = [0, 1, 2, 3, 4].map((step) => sunAt(step, 350, 200));
    assert.ok(heights[0].y + 46 < 0);
    for (let i = 1; i < 5; i += 1) {
      assert.ok(heights[i].y > heights[i - 1].y && heights[i].x > heights[i - 1].x);
      assert.ok(Math.abs(heights[i].x - STEP_X[i - 1] * 350) < 0.01);
    }
    assert.deepEqual(sunAt(9, 350, 200), heights[4]);
    assert.deepEqual(sunAt(-1, 350, 200), heights[0]);
  });

  it("can be read in plain colours at any step and on the way between them, by day and in the evening, light and dark", () => {
    const days = new Set();
    for (const dark of [false, true]) for (const evening of [false, true]) for (let steps = 0; steps <= 4; steps += 0.05) {
      const sky = skyFor({ evening, steps, dark });
      days.add(`${dark} ${evening} ${sky.day}`);
      const picture = cssSky({ ...sky, horizon: 600, clear: 40, sun: { x: 100, y: 100, r: 38 } });
      const back = picture.slice(picture.lastIndexOf("linear-gradient("));
      for (const colour of back.match(/rgb\([^)]*\)/g).slice(0, 3)) assert.ok(reads(sky.day ? ink : cream, light(colour)) >= 4.5, `${steps} ${evening} ${colour}`);
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(sky.floor.slice(i, i + 2), 16));
      // A button on a panel on the floor: the most the words' own colour is ever laid under them.
      const top = sky.day ? [6, 44, 61] : [255, 250, 240];
      assert.ok(reads(sky.day ? inkBelow : cream, light(`rgb(${over(over([r, g, b], top, 0.11), top, 0.14)})`)) >= 4.5, `floor ${sky.floor}`);
    }
    assert.deepEqual([...days].sort(), ["false false false", "false false true", "false true false", "true false false", "true true false"], "only the light setting has full daylight");
  });
});
