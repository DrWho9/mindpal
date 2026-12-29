import { addBarTopStyles } from "../src/bar-tops/build-step.mjs";
import { BAR_TOPS_ON } from "../src/bar-tops/switch.js";
import { added as pieces, bareStyles } from "./look-base.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const { cssFile } = JSON.parse(read("scripts/.last-build.json"));
const built = read("assets/" + cssFile);
const base = bareStyles(built);

test("the switch is ON, and OFF returns the CSS it was given, with no addition", () => {
  assert.equal(BAR_TOPS_ON, true);
  assert.equal(addBarTopStyles(base), addBarTopStyles(base, { on: BAR_TOPS_ON }));
  assert.equal(addBarTopStyles(base, { on: false }), base);
  assert.equal(addBarTopStyles("", { on: false }), "");
});

test("the floating bar and large page titles are added after everything else, and nothing that hides or moves help", () => {
  const styled = addBarTopStyles(base, { on: true });
  assert.ok(styled.startsWith(base));
  const added = styled.slice(base.length);
  assert.match(added, /\.bottom-tabs\b/);
  assert.match(added, /\bh1\b/);
  assert.doesNotMatch(added, /@import|url\s*\(|@font-face|pointer-events|z-index|\.topbar|\.sidebar|\.today-greeting/i);
});

test("the built styles are the ones without the look's later pieces, then this one if it is on, then the diary's if it is", () => {
  // The build runs these before it writes its files, so the last ones may be from before. scripts/verify.mjs looks at the new ones.
  const ways = [["bars", "diary"], ["bars"], ["diary"], []].map(names => base + names.map(name => pieces[name]).join(""));
  assert.ok(ways.includes(built));
});

test("the bar's styles have no rules inside rules, which older phones skip", () => {
  assert.doesNotMatch(read("src/bar-tops/bar-tops.css"), /&/);
});

/** Every block of the bar's styles, as [its screens, its rules]. */
function blocks() {
  const plain = read("src/bar-tops/bar-tops.css").replace(/\/\*[^]*?\*\//g, "");
  const found = [...plain.matchAll(/^@media ([^{]+)\{\n([^]*?)^\}/gm)].map(([, screens, rules]) => [screens.trim(), rules]);
  assert.equal(plain.replace(/^@media [^{]+\{\n[^]*?^\}/gm, "").trim(), "", "nothing stands outside a screen size");
  return found;
}

test("a short screen, a phone on its side or with the keyboard open, keeps the original bar and titles", () => {
  const short = blocks().filter(([screens]) => !screens.includes("(min-height: 500px)"));
  assert.equal(short.length, 1);
  assert.equal(short[0][0], "(min-width: 640.02px) and (max-width: 900px) and (max-height: 499.98px)");
  // Only where the bar begins, and that a word stays on one line. Neither can make it taller or put it over more of the page.
  assert.deepEqual([...short[0][1].matchAll(/\{([^}]*)\}/g)].map(([, rule]) => rule.trim()), ["left: 190px;", "white-space: nowrap;"]);
  // The help box counts a screen as short below the same 500.
  assert.match(read("src/patches/reflect-chat.inject.js"), /\bd<500\b/);
});

/** One rule of the bar on phones, by the end of its selector. */
function phoneRule(end) {
  const phone = blocks().find(([screens]) => screens === "(max-width: 900px) and (min-height: 500px)")[1];
  const found = [...phone.matchAll(/^  ([^{]+) \{([^}]*)\}/gm)].filter(([, selector]) => selector.endsWith(end));
  assert.equal(found.length, 1, end);
  return found[0][2];
}
const px = (text, at) => parseFloat(text.match(at)[1]);

test("the bar is one row and never higher than the original, also when the phone doubles its letters", () => {
  const bar = phoneRule("+ .bottom-tabs"), tab = phoneRule("> .bottom-tab"), icon = phoneRule("> .bottom-tab > svg"), name = phoneRule("> .bottom-tab > span");
  assert.doesNotMatch(read("src/bar-tops/bar-tops.css"), /flex-wrap|padding-bottom|position:/, "one row, in the place and the room of the original");
  assert.match(name, /white-space: nowrap/);
  assert.match(tab, /\)\/normal /, "whole pixels, so its edge lies where it is drawn");
  const letters = px(tab, /clamp\([^,]+,[^,]+, ([\d.]+)px\)/), round = 1.25; // a line of either font, rounded up
  const around = px(icon, /height: ([\d.]+)px/) + px(tab, /gap: ([\d.]+)px/) + 2 * px(tab, /padding: ([\d.]+)px/);
  const under = px(bar, /bottom: max\(([\d.]+)px/) + 2 * px(bar, /border: ([\d.]+)px/) + 2 * px(bar, /padding: ([\d.]+)(?:px)? /);
  // The original: 1 of edge, 4 + 4 around the tabs, and a tab of at least 52 with 7 + 7 around an icon of 20, a gap of 3 and letters of 9.
  const built = read("assets/" + cssFile);
  assert.ok(built.includes("gap:3px;min-height:52px;padding:7px 2px;font-size:10px"), "the original tab is still the one this was counted from");
  for (const size of [1, 1.15, 1.3, 1.5, 2]) {
    const now = under + Math.max(52, around + letters * round * size), original = 9 + Math.max(52, 37 + 9 * 1.15 * size);
    assert.ok(now <= original, `letters ${size} times: ${now}px, the original ${original}px`);
  }
});

test("every name on the bar is whole with letters half as big again from 320 wide, and twice as big from 390 wide", () => {
  const bar = phoneRule("+ .bottom-tabs"), tab = phoneRule("> .bottom-tab");
  const [, least, part, most] = tab.match(/clamp\(([\d.]+)px, ([\d.]+)vw, ([\d.]+)px\)/).map(Number);
  assert.ok(least > 9, "larger than the original's letters on a phone");
  // Today, Explore, Journal, Friends and Companion in this font, one of them open, measured from the font file, in letter sizes.
  const names = 18.3, edges = 2 * px(bar, /border: ([\d.]+)px/) + 4 * px(bar, /gap: ([\d.]+)px/) + 2 * px(bar, /padding: 0 ([\d.]+)px/);
  assert.match(bar, /\n    width: fit-content;/, "it grows with its names");
  for (const width of [320, 340, 351, 360, 375, 384, 390, 393, 402, 412, 430, 440, 480, 600]) {
    const letters = Math.min(Math.max(least, part * width / 100), most), room = width - px(bar, /max-width: calc\(100% - ([\d.]+)px\)/) - edges;
    const wide = names * letters * (width < 390 ? 1.5 : 2);
    assert.ok(wide <= room, `${width} wide: ${wide}px of names in ${room}px`);
  }
});

test("the names on the bar can be read, and the open page's tab has its own colour", () => {
  const bar = phoneRule("+ .bottom-tabs"), light = hex => {
    const [r, g, b] = hex.match(/[0-9a-f]{2}/gi).map(two => parseInt(two, 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  const [ink, glass, on, pill] = ["ink", "glass", "on", "pill"].map(name => light(bar.match(new RegExp(`--bar-${name}: (#[0-9a-f]{6})`))[1]));
  const contrast = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  assert.ok(contrast(ink, glass) >= 7 && contrast(on, pill) >= 7);
  assert.match(bar, /background: var\(--bar-glass\)/);
  assert.match(phoneRule("> .bottom-tab"), /color: var\(--bar-ink\)/);
  const open = phoneRule('> .bottom-tab[aria-current="page"]');
  assert.match(open, /background: var\(--bar-pill\)/);
  assert.match(open, /color: var\(--bar-on\)/);
});
