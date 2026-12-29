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

test("the bar's top edge is no higher than the original's", () => {
  const phone = blocks().find(([screens]) => screens === "(max-width: 900px) and (min-height: 500px)")[1];
  const rule = end => phone.match(new RegExp(end.replace(/[.>]/g, "\\$&") + " \\{([^}]*)\\}"))[1];
  const bar = rule("+ .bottom-tabs".replace("+", "\\+")), tab = rule("> .bottom-tab"), icon = rule("> .bottom-tab > svg");
  const px = (text, at) => parseFloat(text.match(at)[1]);
  const words = 16 * 1.12, inside = px(icon, /height: ([\d.]+)px/) + px(tab, /gap: ([\d.]+)px/) + words + 2 * px(tab, /padding: ([\d.]+)px/);
  const top = px(bar, /bottom: max\(([\d.]+)px/) + 2 * px(bar, /padding: ([\d.]+)px/) + Math.max(inside, px(tab, /min-height: ([\d.]+)px/));
  assert.ok(top <= 61, `the original bar is 61px, this one reaches ${top}px`);
});
