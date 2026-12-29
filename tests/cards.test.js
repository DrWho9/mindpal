import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test, { describe, it } from "node:test";
import { addSolitaire, solitaireStyles } from "../src/cards/build-step.mjs";
import { deal, move, suits, turn, won } from "../src/cards/rules.mjs";
import { runInNewContext } from "node:vm";
import { SOLITAIRE_ON } from "../src/cards/switch.js";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8"), sha = (text) => createHash("sha256").update(text).digest("hex");
const built = () => read(`../assets/${JSON.parse(read("../scripts/.last-build.json")).jsFile}`);
/** The built app with the six joined places taken out again, each of which has to be there once. */
const without = (app) => [
  [app.slice(app.indexOf("var mpCards="), app.indexOf("function Lr(e=new Date)")), ""], ["`Solitaire`,`Later`", "`Later`"], ['"route.solitaire":`Solitaire`,', ""], ["Solitaire:`route.solitaire`,", ""],
  ["t===`Solitaire`&&(0,A.jsx)(mpCardsPage,{onBack:()=>I(`Explore`)}),", ""], ["(0,A.jsx)(mpCardsCard,{}),", ""],
].reduce((next, [put, back]) => { assert.ok(put); assert.equal(next.split(put).length, 2, put.slice(0, 40)); return next.replace(put, () => back); }, app);
const bare = () => (built().includes("var mpCards=") ? without(built()) : built());

// The game's own three tests, from MP-02's klondike.check.mjs, line for line.
for(const size of [1,3]) test('Deal, draw and recycle '+size,()=>{
  const g=deal(size);
  const cards=[...g.stock,...g.columns.flat()];
  assert.equal(new Set(cards.map(c=>c.rank+c.suit)).size,52);
  assert.deepEqual(g.columns.map(p=>p.length),[1,2,3,4,5,6,7]);
  assert.ok(g.columns.every(p=>p.at(-1).up && p.slice(0,-1).every(c=>!c.up)));
  const original=g.stock.slice();
  turn(g);assert.deepEqual(g.waste,original.slice(-size).reverse());
  while(g.stock.length)turn(g);
  turn(g);assert.deepEqual(g.stock,original);assert.equal(g.waste.length,0);
});

test('Tableau runs, reveal, kings and suit foundations',()=>{
  const g=deal(),[from,to,empty]=g.columns;
  const card=(rank,suit,up=true)=>({rank,suit,up});
  from.splice(0,from.length,card(1,'♠',false),card(8,'♥'),card(7,'♣'));
  to.splice(0,to.length,card(9,'♣'));empty.length=0;
  assert.equal(move(g,from,1,empty),false);
  assert.equal(move(g,from,1,to),true);
  assert.equal(from[0].up,true);
  assert.equal(move(g,from,0,g.homes[1]),false);
  assert.equal(move(g,from,0,g.homes[0]),true);
  g.waste.push(card(3,'♠'));assert.equal(move(g,g.waste,0,g.homes[0]),false);
  g.waste.push(card(13,'♦'));assert.equal(move(g,g.waste,0,empty),false);
  assert.equal(move(g,g.waste,1,empty),true);
  assert.equal(won(g),false);
  g.homes=suits.map(s=>Array.from({length:13},(_,i)=>card(i+1,s)));
  assert.equal(won(g),true);
});

describe("solitaire, the switch", () => {
  // Said here once, so that switching it off again is a choice someone makes in two places. A throwaway look may differ.
  it("is ON", { skip: process.env.MINDPAL_LOCAL_LOOK === "yes" }, () => assert.equal(SOLITAIRE_ON, true));
  it("OFF hands back exactly what it was given", () => { const app = bare(); assert.equal(addSolitaire(app, { on: false }), app); assert.doesNotMatch(app, /mpCards|route\.solitaire/); assert.equal(solitaireStyles({ on: false }), ""); });
  // The build runs these before it writes the new files, so the last built app may still be one without it. scripts/verify.mjs looks at the new one.
  it("ON is the app without it plus six joined places, to the letter, and taking them out gives the app back", () => { const app = bare(), next = addSolitaire(app, { on: true }); assert.equal(without(next), app); if (built().includes("var mpCards=")) assert.equal(next, built()); });
  it("a changed app or a second time stops the build", () => { assert.throws(() => addSolitaire(addSolitaire(bare(), { on: true }), { on: true }), /already/); assert.throws(() => addSolitaire("the app", { on: true }), /found 0/); });
});

describe("solitaire, the game that passed", () => {
  it("the rules are MP-02's, byte for byte, and the drawing is too, without the lines that start a program of its own", () => {
    assert.equal(sha(read("../src/cards/rules.mjs")), "26cf439d5910637584f1235299f86732687db82a3446d1fffcc9f58e74f33cf9");
    const its = "if (location.hostname === '127.0.0.1' && 'serviceWorker' in navigator) {\n  navigator.serviceWorker.register('./shell-worker.js').catch(() => {});\n}\n"; assert.equal(sha(read("../src/cards/ui.mjs") + its), "d5eebaa3fcca4e7b5c5cb38b709a164b33532598b0ad710953fff0d5056c1f18");
  });
  it("it starts no program, sends nothing, keeps nothing, and promises nothing about health", () => {
    const all = [...readdirSync(new URL("../src/cards", import.meta.url)).map((name) => read(`../src/cards/${name}`)), read("../src/patches/cards.inject.js")].join("\n"); assert.doesNotMatch(all, /serviceWorker|caches\b|fetch\(|localStorage|sessionStorage|indexedDB|https?:|WebSocket|sendBeacon/);
    assert.doesNotMatch(read("../src/patches/cards.inject.js"), /anxi|depress|stress|sleep|treat|cure|heal|symptom|therap|calm|streak|point|score/i);
  });
});

describe("after Back to Explore, the second tap on that place", () => {
  const source = read("../src/patches/cards.inject.js"), left = source.slice(source.indexOf("function mpCardsLeft("), source.indexOf("function mpCardsPage("));
  /** Presses Back at 100, 100, then taps the thing that's there by then. Says whether the tap got through. */
  function tap(text, { href = null, after = 300, x = 100, detail = 1, helpPage = false } = {}) {
    let guard = null, stopped = false;
    const window = { addEventListener: (kind, does) => { guard = does; }, removeEventListener: () => {} };
    const document = { querySelector: (what) => (what === ".mp-help-first" && helpPage ? {} : null) };
    runInNewContext(`${left};mpCardsLeft(press)`, { window, document, setTimeout: () => 0, press: { detail: 1, timeStamp: 1000, clientX: 100, clientY: 100 } });
    const on = { textContent: text, getAttribute: (name) => (name === "href" ? href : null) };
    guard({ target: { closest: () => on }, timeStamp: 1000 + after, detail, clientX: x, clientY: 100, preventDefault: () => { stopped = true; }, stopImmediatePropagation: () => {} });
    return !stopped;
  }
  it("opens no card for a second and a half, there and nowhere else", () => {
    for (const after of [60, 300, 900, 1400]) assert.equal(tap("Breathing", { after }), false, `${after}`);
    assert.equal(tap("A page", { href: "#Later" }), false);
    assert.equal(tap("Breathing", { after: 1600 }), true);
    assert.equal(tap("Breathing", { x: 140 }), true);
    assert.equal(tap("Breathing", { detail: 0 }), true, "a key or a screen reader");
  });
  it("whatever calls or texts answers at once, whatever its words say, and so does everything on the help page", () => {
    // Each number stands on the help page as it is written there.
    for (const [text, href] of [["13 11 14", "tel:131114"], ["Text 0477 13 11 14", "sms:0477131114"], ["Call 000", "tel:000"], ["Lifeline", "tel:131114"], ["Need support?", null], ["Get support", null]])
      for (const after of [15, 60, 300, 900, 1400]) assert.equal(tap(text, { href, after }), true, `${text} after ${after}`);
    for (const text of ["United States", "Copy", "Back to Today"]) assert.equal(tap(text, { helpPage: true }), true, text);
  });
});
