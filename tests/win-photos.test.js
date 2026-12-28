import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { clockOf, dayName, escapeHtml, winsText, wordWins } from "../src/today/win-photos.js";

const read = (rel) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), "utf8");
const source = read("src/today/win-photos.js");

describe("wins with photos", () => {
  it("shows words saved before, on their own day", () => {
    const store = { version: 1, days: { "2026-09-20": [{ id: "a", text: "Tea", at: new Date(2026, 8, 20, 21, 5).toISOString() }], "2026-09-21": [{ id: "b", text: "Walk", at: "nonsense" }] } };
    assert.deepEqual(wordWins(store, "2026-09-20").map((win) => [win.id, win.text, win.clock, win.wordsOnly]), [["a", "Tea", "9:05 pm", true]]);
    assert.equal(wordWins(store).length, 2);
    assert.equal(wordWins(store, "2026-09-21")[0].clock, "");
  });

  it("names days and times plainly", () => {
    assert.match(dayName("2026-12-24", new Date(2026, 11, 25)), /^Thursday,? 24 December$/);
    assert.match(dayName("2025-01-02", new Date(2026, 11, 25)), /2025$/);
    assert.equal(clockOf(new Date(2026, 0, 1, 0, 7)), "12:07 am");
    assert.equal(winsText(1), "1 win");
    assert.equal(escapeHtml('<b>"&'), "&#60;b&#62;&#34;&#38;");
  });

  it("names the last day with wins from the days alone, never reading every photo, and writes nothing", () => {
    const part = source.slice(source.indexOf("async function lastDay()"), source.indexOf("async function change("));
    assert.match(part, /store\.dayBefore\(today\(\)\)/);
    assert.doesNotMatch(part, /saveWins|addWin|changeWin|dropWin|\.put\(|\.add\(|\.delete\(|setDraft|setTimeout|setInterval/);
    assert.match(source, /dayBefore: async \(day\) => \(await run\("wins", "readonly"/);
  });

  it("has nothing that listens, and never points to a microphone", () => {
    assert.doesNotMatch(source, /speak|speech|microphone|\bmic\b|voice|google|listen(?!er)|getUserMedia|\baudio\b/i);
    const css = read("src/patches/styles.css");
    assert.doesNotMatch(css, /mp-wotd-(speak|ask|hearing)/);
    assert.match(read("scripts/build.mjs"), /createWinPhotos\(\{wins:mpWins,keyOf:mpCalendar\.civilDateKey\}\)/);
  });

  it("sends nothing anywhere and keeps the page rules as they are", () => {
    assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:/);
    assert.doesNotMatch(source, /console\./);
    assert.match(source, /Kept on this phone only/);
    assert.match(read("index.html"), /img-src &#39;self&#39; data: https:;/);
  });

  it("the release notes never ask anyone to clear their data", () => {
    assert.match(read("docs/TIP-DEPLOY.md"), /Never clear site data on a phone someone uses/);
  });
});
