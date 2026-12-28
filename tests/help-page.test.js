import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const read = (file) => readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), "utf8");
const help = read("src/patches/help-page.inject.js");

describe("the Help page's first two buttons", () => {
  it("are 000, then Lifeline, as plain links that call", () => {
    assert.deepEqual([...help.matchAll(/href:`([^`]+)`/g)].map((found) => found[1]), ["tel:000", "tel:131114"]);
  });
  it("never swallow a press, and use no timer", () => {
    assert.doesNotMatch(help, /preventDefault|stopPropagation|stopImmediatePropagation|setTimeout|setInterval|disabled|pointerEvents/);
  });
  it("come before everything else on the page, for Australia only", () => {
    // The build runs these tests before it writes the page, so this reads the recipe. scripts/verify.mjs then reads the page itself.
    const build = read("scripts/build.mjs");
    assert.ok(build.includes("children:[e===\\`AU\\`&&(0,A.jsx)(mpHelpFirst,{opening:mpOpening}),"));
    assert.equal(build.split("(0,A.jsx)(mpHelpFirst,").length, 2);
  });
});
