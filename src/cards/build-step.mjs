/** Puts solitaire into the app, only while its switch is on. OFF hands back exactly what it was given. */
import { readFileSync } from "node:fs";
import { SOLITAIRE_ON } from "./switch.js";

const source = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8").trim();

/**
 * The game as MP-02 wrote it, on one part of MindPal's page. Its drawing file asks for `document` and `addEventListener`: here it's given
 * the page of the game alone, so it can't reach the rest of MindPal, and leaving the page is to it what closing its own page was.
 */
function game() {
  const drawing = source("./ui.mjs"), first = "import {deal,turn,move,suits,won} from './rules.mjs';";
  if (!drawing.startsWith(first)) throw new Error("Solitaire: its drawing file no longer starts as expected");
  return `var mpCards=(function(){\n${source("./rules.mjs").replace(/^export /gm, "")}\nreturn{start(page){
let leaving=[],addEventListener=(kind,does)=>{kind===\`pagehide\`&&leaving.push(does)};
let document={querySelector:what=>page.querySelector(what),createElement:kind=>page.ownerDocument.createElement(kind),get activeElement(){return page.ownerDocument.activeElement}};
(()=>{\n${drawing.slice(first.length)}\n})();
return()=>leaving.forEach(does=>does());
}};\n})();`;
}

export function addSolitaire(app, { on = SOLITAIRE_ON } = {}) {
  if (on !== true) return app;
  if (app.includes("var mpCards=")) throw new Error("Solitaire: already in this build");
  const places = [
    ["code", "function Lr(e=new Date)", (at) => `${game()}\n${source("../patches/cards.inject.js")}\n${at}`],
    ["address", "`Later`,`Evening`,`Problem`,", (at) => `\`Solitaire\`,${at}`],
    ["name", '"route.evening":`Before you sleep`,', (at) => `${at}"route.solitaire":\`Solitaire\`,`],
    ["name place", "Evening:`route.evening`,", (at) => `${at}Solitaire:\`route.solitaire\`,`],
    ["page", "t===`Later`&&(0,A.jsx)(mpLaterPage", (at) => `t===\`Solitaire\`&&(0,A.jsx)(mpCardsPage,{onBack:()=>I(\`Explore\`)}),${at}`],
    ["card", "(0,A.jsx)(mpYourBooksCard,{}),", (at) => `${at}(0,A.jsx)(mpCardsCard,{}),`],
  ];
  return places.reduce((next, [label, at, put]) => {
    const found = next.split(at).length - 1;
    if (found !== 1) throw new Error(`Solitaire ${label}: expected 1 place to join, found ${found}`);
    return next.replace(at, () => put(at));
  }, app);
}

export function solitaireStyles({ on = SOLITAIRE_ON } = {}) {
  return on === true ? `\n${source("../patches/cards.css")}\n` : "";
}
