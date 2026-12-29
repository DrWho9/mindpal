import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { detectCrisisIntent } from "../src/reflect/prompt.js";
import { appointmentCompanionPrompt } from "../src/problems/hubs.js";

const read = (file) => readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), "utf8");
const companion = read("src/patches/companion-demo.inject.js");
const reflect = read("src/patches/reflect-chat.inject.js");

describe("the Companion's check for worrying words", () => {
  it("is Reflect's own check and Reflect's own box: there is only one of each", () => {
    assert.match(companion, /mpReflect\.detectCrisisIntent\(/);
    assert.match(companion, /stopped\?\(0,A\.jsx\)\(mpHumanHelp,\{onHelp:e,pressed:stopAt\}\):null/);
    assert.match(reflect, /r\.crisis\?\(0,A\.jsx\)\(mpHumanHelp,\{onHelp:t,pressed:stopAt\}\):null/);
    assert.equal((companion + reflect).split("urgent-box mp-reflect-crisis").length, 2);
  });
  it("puts 000 first, then Lifeline, then Help me now, and what they mean after them", () => {
    const box = reflect.slice(reflect.indexOf("function mpHumanHelp("), reflect.indexOf("function mpReflectPage("));
    const order = ["CRISIS_COPY.title", "CRISIS_COPY.emergencyLabel", "CRISIS_COPY.lifelineLabel", "`Help me now`", "CRISIS_COPY.body"].map((part) => box.indexOf(part));
    assert.ok(order[0] > 0);
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
  });
  it("puts the whole of 000 first, then the heading, when there is no room for all of it, and uses no timer", () => {
    const box = reflect.slice(reflect.indexOf("let mpLastPress="), reflect.indexOf("function mpReflectPage("));
    assert.match(box, /\[\[head,\.\.\.o\],\[head,o\[0\]\],\[o\[0\]\]\]/);
    assert.match(box, /querySelectorAll\(`a,button`\)/);
    assert.doesNotMatch(box, /setTimeout|setInterval|Date\.now|performance\.now|timeStamp/);
  });
  it("fills the screen without asking its column for more room, so the column beside the Companion's picture cannot push it off the left edge", () => {
    const box = reflect.slice(reflect.indexOf("function mpHumanHelp("), reflect.indexOf("function mpReflectPage("));
    const fill = box.slice(box.indexOf("let c=r.getBoundingClientRect(),left="), box.indexOf("r.style.minHeight="));
    for (const [left, width, screen] of [[20, 280, 320], [73, 827, 915], [512.5, 330.25, 915], [560, 380, 1000]]) {
      const style = {}, r = { style, getBoundingClientRect: () => ({ left, width }) };
      new Function("r", "u", "window", `{${fill}`)(r, screen, { scrollX: 0 });
      assert.equal(parseFloat(style.marginLeft), -left);
      assert.equal(parseFloat(style.width), screen);
      assert.ok(Math.abs(parseFloat(style.marginLeft) + parseFloat(style.width) + parseFloat(style.marginRight) - width) < .001, "the room it had before");
    }
    assert.match(box, /r\.style\.marginLeft=r\.style\.marginRight=r\.style\.width=``;/, "measured afresh each time");
  });
  it("sits in front of the one line that sends", () => {
    const send = companion.slice(companion.indexOf("async function sendLive("));
    assert.ok(send.indexOf("worrying(text)") > 0 && send.indexOf("worrying(text)") < send.indexOf("sendCompanionChat("));
    assert.equal(companion.split("sendCompanionChat(").length, 2);
    // Once stopped, nothing goes, however it was put in: typed, or spoken while the page still has Speak.
    assert.match(send, /if\(!text\|\|busyRef\.current\|\|stopped\|\|worrying\(text\)\)return;/);
  });
  it("is not set off by any of MindPal's own starter lines", () => {
    const lines = read("src/data/feeling-kits.json") + read("src/data/problem-hubs.json");
    const starters = [...lines.matchAll(/"companionPrompt": ("(?:[^"\\]|\\.)*")/g)].map((found) => JSON.parse(found[1])).concat(appointmentCompanionPrompt());
    assert.ok(starters.length > 30);
    for (const line of starters) assert.equal(detectCrisisIntent(line).crisis, false, line);
  });
});
