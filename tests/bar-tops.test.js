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
  assert.equal(addBarTopStyles(base), addBarTopStyles(base, { on: true }));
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

test("the built styles are the ones without the look's later pieces, then this one, then the diary's", () => {
  // The build runs these before it writes its files, so the last ones may be from before. scripts/verify.mjs looks at the new ones.
  if (built !== base) assert.equal(built, base + pieces.bars + pieces.diary);
});

test("the bar's styles have no rules inside rules, which older phones skip", () => {
  assert.doesNotMatch(read("src/bar-tops/bar-tops.css"), /&/);
});
