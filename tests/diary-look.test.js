import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DIARY_LOOK_ON } from "../src/diary-look/switch.js";
import { bareStyles } from "./look-base.mjs";

const source = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const sheet = source("index.html").match(/href="\/mindpal\/(assets\/index-[\w-]+\.css)"/)[1];
const original = bareStyles(source(sheet));

test("the diary and wins switch is ON, and OFF keeps the entire CSS file byte-identical", async () => {
  const { addDiaryLookStyles } = await import("../src/diary-look/build-step.mjs");
  assert.equal(DIARY_LOOK_ON, true);
  assert.equal(addDiaryLookStyles(original), addDiaryLookStyles(original, { on: DIARY_LOOK_ON }));
  assert.equal(addDiaryLookStyles(original, { on: false }), original);
});

test("ON appends only the local stylesheet and includes both scopes, without a fetch or new content", async () => {
  const { addDiaryLookStyles } = await import("../src/diary-look/build-step.mjs");
  const extra = source("src/diary-look/pages.css");
  const result = addDiaryLookStyles(original, { on: true });
  assert.equal(result.slice(0, original.length), original);
  assert.equal(result.slice(original.length).trim(), extra.trim());
  assert.match(extra, /\.mp-lane-journal/);
  assert.match(extra, /dialog\.mp-look\[open\]/);
  assert.doesNotMatch(extra, /@import|url\s*\(|\bcontent\s*:|@font-face|\bdisplay\s*:\s*none|visibility\s*:\s*hidden/i);
});

test("the diary helper requires a strict boolean to opt in", async () => {
  const { addDiaryLookStyles } = await import("../src/diary-look/build-step.mjs");
  for (const on of ["off", "false", "true", 1, null]) {
    assert.equal(addDiaryLookStyles(original, { on }) === original, true, String(on));
  }
});

test("a phone set to dark gets the same warm page, since MindPal's pages have no dark version", () => {
  assert.doesNotMatch(source("src/diary-look/pages.css") + source("src/bar-tops/bar-tops.css"), /prefers-color-scheme/);
});
